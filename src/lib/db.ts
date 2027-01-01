// Banco do Fornum (Postgres do Supabase). Só no servidor.
// A Vercel cria POSTGRES_URL ao conectar o Supabase pela aba Storage.
// Sem a variável, as funções devolvem null e o protótipo segue com dados de exemplo.

import postgres from "postgres";
import net from "node:net";
import { createHash } from "node:crypto";

type Sql = ReturnType<typeof postgres>;
const g = globalThis as typeof globalThis & { __fornumSql?: Sql; __fornumSqlUse?: number; __fornumSchema?: Promise<void> };

// A Vercel congela o servidor parado. Ao acordar, as conexões de antes podem ter morrido sem aviso, e o
// driver espera a resposta para sempre: a tela fica em "Carregando…" até esse servidor ser trocado.
/** Parado por mais que isso: começa com conexões novas. */
const STALE_MS = 10_000;
/** Conexão sem nenhum byte por esse tempo é derrubada. A consulta presa vira erro em vez de esperar para sempre. */
const SILENCE_MS = 20_000;

/** Devolve o socket já conectando: o que for escrito antes de conectar espera na fila do Node. */
function openSocket(o: { host: string[]; port: number[] }) {
  const s = net.connect(o.port[0], o.host[0]) as net.Socket & { host?: string };
  s.host = o.host[0]; // o driver usa no SNI
  s.setTimeout(SILENCE_MS, () => s.destroy());
  return s;
}

export function db(): Sql | null {
  const url = process.env.POSTGRES_URL;
  if (!url) return null;
  const now = performance.now(); // Date.now() aqui quebra o build: o Next não deixa ler a hora ao pré-gerar página
  if (g.__fornumSql && now - (g.__fornumSqlUse ?? now) > STALE_MS) {
    // quem ainda estiver no meio de uma consulta tem 5 s para terminar
    void g.__fornumSql.end({ timeout: 5 }).catch(() => {});
    g.__fornumSql = undefined;
  }
  g.__fornumSqlUse = now;
  if (!g.__fornumSql) {
    const local = /localhost|127\.0\.0\.1/.test(url);
    // pooler do Supabase (porta 6543) não aceita prepared statements
    // a Vercel põe parâmetros extras no endereço (sslmode, supa); o SSL vai pela opção abaixo
    g.__fornumSql = postgres(url.split("?")[0], { onnotice: () => {}, prepare: false, max: 3, idle_timeout: 20, ssl: local ? false : "require", connection: { idle_in_transaction_session_timeout: 15000 }, socket: openSocket } as postgres.Options<Record<string, postgres.PostgresType>>);
  }
  return g.__fornumSql;
}

/**
 * Cria as tabelas na primeira vez. Com o RLS ligado e sem políticas, a chave
 * pública do Supabase não lê nada: só o servidor do Fornum acessa.
 */
export async function ready(): Promise<Sql | null> {
  const sql = db();
  if (!sql) return null;
  // vários servidores sobem juntos depois de um deploy: a trava garante que só um cria as tabelas por vez.
  // Se a versão gravada já é a atual, não roda DDL nenhuma: "alter table" trava a tabela inteira
  // e, preso atrás de uma transação aberta, fazia todas as outras consultas esperarem.
  g.__fornumSchema ??= schemaIsCurrent(sql)
    .then((ok) => ok ? undefined : sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(724001)`;
      await tx`set local lock_timeout = '4s'`;
      await tx.unsafe(SCHEMA);
      await tx`insert into fornum_schema (id, version) values (1, ${SCHEMA_VERSION}) on conflict (id) do update set version = excluded.version, applied_at = now()`;
    }).then(() => undefined))
    .catch((e) => {
      g.__fornumSchema = undefined;
      throw e;
    });
  await g.__fornumSchema;
  return sql;
}

const SCHEMA = `
      create table if not exists fornum_schema (id integer primary key, version text not null, applied_at timestamptz not null default now());
      create table if not exists customers (
        id uuid primary key default gen_random_uuid(),
        store_slug text not null,
        phone text not null,
        first_name text not null,
        last_name text not null,
        email text not null,
        source text not null default 'cardapio',
        marketing_opt_in boolean not null default false,
        opt_in_at timestamptz,
        opt_in_text text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (store_slug, phone)
      );
      create table if not exists orders (
        id uuid primary key default gen_random_uuid(),
        store_slug text not null,
        code text not null,
        customer_id uuid references customers(id),
        customer_name text not null,
        customer_phone text not null,
        type text not null check (type in ('delivery', 'retirada')),
        address text,
        distance_km numeric(5, 1),
        delivery_fee_cents integer not null default 0,
        items jsonb not null,
        total_cents integer not null,
        payment_method text not null check (payment_method in ('pix', 'credito', 'maquininha', 'dinheiro')),
        payment_status text not null check (payment_status in ('aguardando', 'aprovado', 'na_entrega', 'recusado')),
        change_for_cents integer,
        mp_order_id text,
        status text not null default 'analise' check (status in ('analise', 'preparo', 'pronto', 'entrega', 'finalizado', 'cancelado')),
        promised_min integer not null default 40,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (store_slug, code)
      );
      create index if not exists orders_live on orders (store_slug, created_at desc) where status not in ('finalizado', 'cancelado');
      create table if not exists store_members (
        id uuid primary key default gen_random_uuid(),
        store_slug text not null,
        email text not null,
        user_id uuid,
        name text,
        role text not null check (role in ('admin', 'gerente', 'cozinha')),
        status text not null default 'convidado' check (status in ('convidado', 'ativo', 'removido')),
        invite_hash text,
        invite_expires_at timestamptz,
        invited_by text,
        created_at timestamptz not null default now(),
        accepted_at timestamptz,
        updated_at timestamptz not null default now(),
        unique (store_slug, email)
      );
      create index if not exists store_members_user on store_members (user_id);
      create unique index if not exists store_members_invite on store_members (invite_hash) where invite_hash is not null;
      create table if not exists access_log (
        id bigserial primary key,
        store_slug text not null,
        user_id uuid,
        email text,
        action text not null,
        detail text,
        ip text,
        user_agent text,
        created_at timestamptz not null default now()
      );
      create index if not exists access_log_recent on access_log (store_slug, created_at desc);
      create index if not exists access_log_fail on access_log (email, created_at desc) where action = 'login_falhou';
      create table if not exists menus (
        store_slug text primary key,
        data jsonb not null,
        updated_by text,
        updated_at timestamptz not null default now()
      );
      alter table menus enable row level security;
      create table if not exists store_settings (
        store_slug text primary key,
        data jsonb not null,
        updated_at timestamptz not null default now()
      );
      alter table store_settings enable row level security;
      create table if not exists cash_entries (
        id bigint generated always as identity primary key,
        store_slug text not null,
        kind text not null check (kind in ('entrada', 'saida')),
        reason text not null,
        description text not null default '',
        method text not null check (method in ('dinheiro', 'pix', 'cartao')),
        amount_cents integer not null check (amount_cents > 0),
        created_by text,
        created_at timestamptz not null default now()
      );
      create index if not exists cash_entries_day on cash_entries (store_slug, created_at);
      alter table cash_entries enable row level security;
      create table if not exists cash_sessions (
        id bigint generated always as identity primary key,
        store_slug text not null,
        opened_at timestamptz not null default now(),
        opened_by text,
        opening_cents integer not null check (opening_cents >= 0),
        closed_at timestamptz,
        closed_by text,
        expected_cents integer,
        counted_cents integer,
        note text not null default ''
      );
      create unique index if not exists cash_sessions_one_open on cash_sessions (store_slug) where closed_at is null;
      create index if not exists cash_sessions_store on cash_sessions (store_slug, opened_at desc);
      alter table cash_sessions enable row level security;
      alter table cash_entries add column if not exists session_id bigint;
      alter table cash_entries add column if not exists canceled_at timestamptz;
      alter table cash_entries add column if not exists canceled_by text;
      create table if not exists courier_checks (
        id bigint generated always as identity primary key,
        store_slug text not null,
        courier_id text not null,
        order_codes text[] not null,
        checked_at timestamptz not null default now(),
        ip text
      );
      create index if not exists courier_checks_by on courier_checks (store_slug, courier_id, checked_at desc);
      alter table courier_checks enable row level security;
      create table if not exists couriers (
        id bigint generated always as identity primary key,
        store_slug text not null,
        name text not null,
        phone text not null,
        token text not null unique,
        created_by text,
        created_at timestamptz not null default now(),
        removed_at timestamptz,
        removed_by text
      );
      create index if not exists couriers_store on couriers (store_slug) where removed_at is null;
      alter table couriers enable row level security;
      alter table couriers add column if not exists last_lat double precision;
      alter table couriers add column if not exists last_lng double precision;
      alter table couriers add column if not exists last_acc integer;
      alter table couriers add column if not exists last_at timestamptz;
      alter table couriers add column if not exists loc_off_at timestamptz;
      alter table orders add column if not exists courier_id text;
      alter table orders add column if not exists courier_payout_cents integer;
      alter table orders add column if not exists dispatched_at timestamptz;
      alter table orders add column if not exists delivered_at timestamptz;
      alter table orders add column if not exists delivery_proof text;
      create index if not exists orders_courier on orders (store_slug, courier_id, status);
      alter table orders add column if not exists settlement_id bigint;
      alter table orders add column if not exists origin text not null default 'cardapio';
      create table if not exists courier_settlements (
        id bigint generated always as identity primary key,
        store_slug text not null,
        courier_id text not null,
        courier_name text not null,
        order_codes text[] not null,
        daily_cents integer not null,
        payouts_cents integer not null,
        due_cents integer not null,
        cash_cents integer not null,
        settled_by text not null,
        settled_at timestamptz not null default now()
      );
      create index if not exists courier_settlements_store on courier_settlements (store_slug, settled_at desc);
      alter table courier_settlements enable row level security;
      create table if not exists geo_cache (
        key text primary key,
        km numeric(6,1) not null,
        formatted text not null,
        created_at timestamptz not null default now()
      );
      alter table geo_cache enable row level security;
      create table if not exists purchase_invoices (
        id bigint generated always as identity primary key,
        store_slug text not null,
        access_key text,
        number text,
        issued_at timestamptz,
        supplier text not null,
        cnpj text,
        total_cents integer not null,
        source text not null,
        category_id text,
        created_by text,
        created_at timestamptz not null default now()
      );
      create unique index if not exists purchase_invoices_key on purchase_invoices (store_slug, access_key) where access_key is not null and access_key <> '';
      create index if not exists purchase_invoices_store on purchase_invoices (store_slug, issued_at desc);
      alter table purchase_invoices enable row level security;
      create table if not exists purchase_items (
        id bigint generated always as identity primary key,
        invoice_id bigint not null references purchase_invoices (id) on delete cascade,
        line integer not null,
        item_key text not null,
        code text,
        description text not null,
        ncm text,
        qty numeric not null,
        unit text not null,
        unit_cents numeric not null,
        total_cents integer not null,
        category_id text not null,
        category_source text not null
      );
      create index if not exists purchase_items_invoice on purchase_items (invoice_id);
      create index if not exists purchase_items_key on purchase_items (item_key);
      alter table purchase_items enable row level security;
      create table if not exists finance_items (
        store_slug text not null,
        item_key text not null,
        name text not null,
        category_id text,
        content_qty numeric,
        base_unit text,
        updated_at timestamptz not null default now(),
        primary key (store_slug, item_key)
      );
      alter table finance_items add column if not exists manual_price_cents numeric;
      alter table finance_items add column if not exists manual_at timestamptz;
      alter table finance_items enable row level security;
      create table if not exists recipes (
        store_slug text not null,
        product_id text not null,
        lines jsonb not null default '[]'::jsonb,
        updated_by text,
        updated_at timestamptz not null default now(),
        primary key (store_slug, product_id)
      );
      alter table recipes enable row level security;
      create table if not exists photos (
        id text primary key,
        store_slug text not null,
        mime text not null,
        data bytea not null,
        created_at timestamptz not null default now()
      );
      alter table photos enable row level security;
      create table if not exists geo_hits (ip text not null, at timestamptz not null default now());
      create index if not exists geo_hits_ip on geo_hits (ip, at);
      alter table geo_hits enable row level security;
      alter table orders add column if not exists status_log jsonb not null default '[]';
      alter table orders add column if not exists scheduled_for timestamptz;
      alter table orders add column if not exists utm jsonb;
      alter table orders add column if not exists ads jsonb;
      -- chave do link de acompanhamento; pedidos antigos ficam sem e abrem sem dados pessoais
      alter table orders add column if not exists access_token text;
      alter table customers add column if not exists ads_opt_out boolean not null default false;
      -- histórico de antes do Fornum (importação de planilha), separado dos pedidos do Fornum
      alter table customers add column if not exists ext_source text;
      alter table customers add column if not exists ext_orders integer;
      alter table customers add column if not exists ext_last_order date;
      alter table customers add column if not exists ext_segment text;
      alter table customers add column if not exists ext_products text;
      alter table customers add column if not exists tags text[] not null default '{}';
      create table if not exists customer_tag_log (
        id bigint generated always as identity primary key,
        store_slug text not null,
        created_by text,
        tag text not null,
        removed boolean not null,
        total integer not null,
        created_at timestamptz not null default now()
      );
      alter table customer_tag_log enable row level security;
      create table if not exists customer_imports (
        id bigint generated always as identity primary key,
        store_slug text not null,
        created_by text,
        format text not null,
        totals jsonb not null,
        created_at timestamptz not null default now()
      );
      alter table customer_imports enable row level security;
      create table if not exists store_secrets (name text primary key, value text not null, updated_at timestamptz not null default now());
      alter table store_secrets enable row level security;
      create table if not exists conversion_events (
        id bigserial primary key,
        store_slug text not null,
        platform text not null check (platform in ('meta', 'tiktok')),
        event_name text not null,
        event_id text not null,
        payload jsonb not null,
        status text not null default 'pendente' check (status in ('pendente', 'enviado', 'erro', 'descartado')),
        attempts integer not null default 0,
        last_error text,
        response jsonb,
        next_try_at timestamptz not null default now(),
        sent_at timestamptz,
        created_at timestamptz not null default now(),
        unique (store_slug, platform, event_name, event_id)
      );
      create index if not exists conversion_events_queue on conversion_events (next_try_at) where status = 'pendente';
      alter table conversion_events enable row level security;
      -- iFood: loja vinculada, eventos recebidos (dedupe pelo id) e o vínculo do pedido
      create table if not exists ifood_stores (
        store_slug text primary key,
        merchant_id text not null unique,
        merchant_name text not null default '',
        auto_accept boolean not null default false,
        linked_by text,
        linked_at timestamptz not null default now()
      );
      -- minutos do aceite até o "pronto automático" (só iFood)
      alter table ifood_stores add column if not exists ready_min integer not null default 8 check (ready_min between 3 and 60);
      alter table ifood_stores enable row level security;
      create table if not exists ifood_events (
        id text primary key,
        code text not null,
        order_id text,
        merchant_id text,
        payload jsonb not null,
        event_at timestamptz not null default now(),
        received_at timestamptz not null default now(),
        processed_at timestamptz,
        claimed_until timestamptz,
        attempts integer not null default 0,
        error text
      );
      create index if not exists ifood_events_pending on ifood_events (event_at) where processed_at is null;
      create index if not exists ifood_events_order on ifood_events (order_id);
      create index if not exists ifood_events_received on ifood_events (received_at);
      alter table ifood_events enable row level security;
      -- negociação aberta pelo cliente (cancelamento, reembolso ou atraso) e a resposta da loja
      create table if not exists ifood_disputes (
        id text primary key,
        store_slug text not null,
        order_code text not null,
        metadata jsonb not null,
        expires_at timestamptz,
        created_at timestamptz not null default now(),
        claimed_until timestamptz,
        answer jsonb,
        answered_by text,
        answered_at timestamptz,
        status text,
        settled_at timestamptz
      );
      create index if not exists ifood_disputes_open on ifood_disputes (store_slug) where answer is null and settled_at is null;
      alter table ifood_disputes enable row level security;
      create table if not exists ifood_state (key text primary key, at timestamptz not null);
      alter table ifood_state enable row level security;
      -- apps pelo padrão Open Delivery (99Food hoje, Keeta depois): loja vinculada e eventos recebidos
      create table if not exists od_stores (
        app text not null,
        store_slug text not null,
        shop_id text not null,
        merchant_id text,
        auto_accept boolean not null default false,
        -- minutos do aceite até o "pronto automático"; vazio = desligado
        ready_min integer check (ready_min between 3 and 60),
        linked_by text,
        linked_at timestamptz not null default now(),
        primary key (app, store_slug),
        unique (app, shop_id)
      );
      alter table od_stores enable row level security;
      create table if not exists od_events (
        app text not null,
        id text not null,
        type text not null,
        order_id text not null,
        store_slug text not null,
        payload jsonb not null,
        event_at timestamptz not null default now(),
        received_at timestamptz not null default now(),
        processed_at timestamptz,
        claimed_until timestamptz,
        attempts integer not null default 0,
        error text,
        primary key (app, id)
      );
      create index if not exists od_events_pending on od_events (app, event_at) where processed_at is null;
      create index if not exists od_events_order on od_events (app, order_id);
      alter table od_events enable row level security;
      create table if not exists od_state (key text primary key, at timestamptz not null);
      alter table od_state enable row level security;
      alter table orders add column if not exists external_id text;
      alter table orders add column if not exists external_display_id text;
      alter table orders add column if not exists external jsonb;
      create unique index if not exists orders_external on orders (origin, external_id) where external_id is not null;
      -- só troca a regra do pagamento quando ainda não aceita 'ifood' (não trava a tabela a cada subida)
      do $$ begin
        if not exists (select 1 from pg_constraint where conname = 'orders_payment_method_check' and conrelid = 'orders'::regclass and pg_get_constraintdef(oid) like '%99food%') then
          alter table orders drop constraint if exists orders_payment_method_check;
          alter table orders add constraint orders_payment_method_check check (payment_method in ('pix', 'credito', 'maquininha', 'dinheiro', 'ifood', '99food'));
        end if;
      end $$;
      -- WhatsApp (Cloud API, coexistência): conta da loja, conversas, modelos, fila de saída, campanhas e eventos
      create table if not exists wa_accounts (
        store_slug text primary key,
        waba_id text not null,
        phone_number_id text not null unique,
        display_phone text not null default '',
        verified_name text not null default '',
        status text not null default 'conectado' check (status in ('conectado', 'sincronizando', 'erro', 'desconectado')),
        error text,
        coexistence boolean not null default true,
        sync_requested_at timestamptz,
        history_progress integer not null default 0,
        history_declined boolean not null default false,
        notices jsonb not null default '{}',
        connected_by text,
        connected_at timestamptz not null default now()
      );
      alter table wa_accounts enable row level security;
      -- validade do token da Meta (null: não vence). Conexão anterior à coluna: 60 dias desde que foi feita
      do $$ begin
        if not exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'wa_accounts' and column_name = 'token_expira_em') then
          alter table wa_accounts add column token_expira_em timestamptz;
          update wa_accounts set token_expira_em = connected_at + interval '60 days' where status <> 'desconectado';
        end if;
      end $$;
      alter table wa_accounts add column if not exists precisa_reconectar boolean not null default false;
      alter table wa_accounts add column if not exists teste boolean not null default false;
      create table if not exists wa_contacts (
        id bigint generated always as identity primary key,
        store_slug text not null,
        wa_id text not null,
        phone_key text not null,
        profile_name text,
        saved_name text,
        customer_id uuid references customers(id) on delete set null,
        last_message_at timestamptz,
        last_inbound_at timestamptz,
        last_text text,
        unread integer not null default 0,
        opted_out_at timestamptz,
        created_at timestamptz not null default now(),
        unique (store_slug, phone_key)
      );
      create index if not exists wa_contacts_recent on wa_contacts (store_slug, last_message_at desc);
      alter table wa_contacts enable row level security;
      create table if not exists wa_messages (
        id bigint generated always as identity primary key,
        store_slug text not null,
        contact_id bigint not null references wa_contacts(id) on delete cascade,
        wamid text unique,
        direction text not null check (direction in ('in', 'out')),
        source text not null check (source in ('cliente', 'fornum', 'celular')),
        type text not null default 'text',
        text text,
        media_id text,
        status text,
        error text,
        order_code text,
        campaign_id bigint,
        at timestamptz not null default now()
      );
      create index if not exists wa_messages_chat on wa_messages (contact_id, at);
      create index if not exists wa_messages_old on wa_messages (at);
      alter table wa_messages enable row level security;
      create table if not exists wa_templates (
        store_slug text not null,
        name text not null,
        kind text not null,
        label text not null,
        category text not null,
        body text not null,
        button_text text,
        button_url text,
        meta_id text,
        status text not null default 'PENDING',
        reason text,
        created_at timestamptz not null default now(),
        primary key (store_slug, name)
      );
      alter table wa_templates enable row level security;
      create table if not exists wa_campaigns (
        id bigint generated always as identity primary key,
        store_slug text not null,
        name text not null,
        template_name text not null,
        audience text not null,
        days integer,
        total integer not null default 0,
        scheduled_at timestamptz not null default now(),
        canceled_at timestamptz,
        created_by text,
        created_at timestamptz not null default now()
      );
      create index if not exists wa_campaigns_store on wa_campaigns (store_slug, created_at desc);
      alter table wa_campaigns add column if not exists tag text;
      alter table wa_campaigns enable row level security;
      create table if not exists wa_outbox (
        id bigint generated always as identity primary key,
        store_slug text not null,
        kind text not null check (kind in ('aviso', 'campanha', 'descadastro')),
        dedupe text not null,
        phone text not null,
        template_name text,
        params jsonb not null default '[]',
        text text,
        order_code text,
        campaign_id bigint,
        customer_id uuid,
        status text not null default 'pendente' check (status in ('pendente', 'enviado', 'erro', 'cancelado')),
        attempts integer not null default 0,
        last_error text,
        wamid text,
        next_try_at timestamptz not null default now(),
        expires_at timestamptz,
        sent_at timestamptz,
        created_at timestamptz not null default now(),
        unique (store_slug, dedupe)
      );
      create index if not exists wa_outbox_queue on wa_outbox (next_try_at) where status = 'pendente';
      create index if not exists wa_outbox_campaign on wa_outbox (campaign_id);
      alter table wa_outbox enable row level security;
      create table if not exists wa_events (
        id text primary key,
        payload jsonb,
        received_at timestamptz not null default now(),
        processed_at timestamptz,
        claimed_until timestamptz,
        attempts integer not null default 0,
        error text
      );
      create index if not exists wa_events_pending on wa_events (received_at) where processed_at is null;
      alter table wa_events enable row level security;
      alter table store_members enable row level security;
      alter table access_log enable row level security;
      alter table customers enable row level security;
      alter table orders enable row level security;
      -- atendente do WhatsApp: conversas, mensagens, cada execução do modelo e as sacolas enviadas por link
      create table if not exists atendente_conversas (
        id bigint generated always as identity primary key,
        store_slug text not null,
        canal text not null check (canal in ('whatsapp', 'simulador')),
        wa_id text not null,
        nome text not null default '',
        precisa_atendimento boolean not null default false,
        handoff_motivo text,
        handoff_em timestamptz,
        pausada_ate timestamptz,
        criada_em timestamptz not null default now(),
        ultima_em timestamptz not null default now(),
        unique (store_slug, canal, wa_id)
      );
      create index if not exists atendente_conversas_recentes on atendente_conversas (store_slug, ultima_em desc);
      alter table atendente_conversas enable row level security;
      create table if not exists atendente_mensagens (
        id bigint generated always as identity primary key,
        conversa_id bigint not null references atendente_conversas (id) on delete cascade,
        de text not null check (de in ('cliente', 'agente', 'loja')),
        texto text not null,
        ferramentas jsonb,
        criada_em timestamptz not null default now()
      );
      create index if not exists atendente_mensagens_conversa on atendente_mensagens (conversa_id, id);
      alter table atendente_mensagens enable row level security;
      create table if not exists atendente_execucoes (
        id bigint generated always as identity primary key,
        store_slug text not null,
        conversa_id bigint references atendente_conversas (id) on delete set null,
        entrada text not null,
        saida jsonb not null,
        ferramentas jsonb not null,
        modelo text not null,
        input_tokens integer not null default 0,
        output_tokens integer not null default 0,
        cache_read_tokens integer not null default 0,
        cache_write_tokens integer not null default 0,
        custo_usd numeric(12, 6) not null default 0,
        erro text,
        criada_em timestamptz not null default now()
      );
      create index if not exists atendente_execucoes_loja on atendente_execucoes (store_slug, criada_em);
      alter table atendente_execucoes enable row level security;
      create table if not exists atendente_sacolas (
        id text primary key,
        store_slug text not null,
        canal text not null,
        conversa_id bigint references atendente_conversas (id) on delete set null,
        itens jsonb not null,
        modo text check (modo in ('delivery', 'retirada')),
        criada_em timestamptz not null default now(),
        expira_em timestamptz not null
      );
      create index if not exists atendente_sacolas_loja on atendente_sacolas (store_slug, criada_em);
      alter table atendente_sacolas enable row level security;
      alter table atendente_sacolas add column if not exists endereco text;
      -- atendente ligado ao WhatsApp: mensagem aguardando resposta, trava de uma resposta por vez e a origem 'atendente'
      alter table wa_messages add column if not exists atendente_pendente boolean not null default false;
      create index if not exists wa_messages_atendente on wa_messages (contact_id) where atendente_pendente;
      alter table wa_contacts add column if not exists atendente_trava timestamptz;
      do $$ begin
        if not exists (select 1 from pg_constraint where conname = 'wa_messages_source_check' and conrelid = 'wa_messages'::regclass and pg_get_constraintdef(oid) like '%atendente%') then
          alter table wa_messages drop constraint if exists wa_messages_source_check;
          alter table wa_messages add constraint wa_messages_source_check check (source in ('cliente', 'fornum', 'celular', 'atendente'));
        end if;
        if not exists (select 1 from pg_constraint where conname = 'wa_outbox_kind_check' and conrelid = 'wa_outbox'::regclass and pg_get_constraintdef(oid) like '%atendente%') then
          alter table wa_outbox drop constraint if exists wa_outbox_kind_check;
          alter table wa_outbox add constraint wa_outbox_kind_check check (kind in ('aviso', 'campanha', 'descadastro', 'atendente'));
        end if;
      end $$;
      -- fidelização: extrato do cashback. Entradas (crédito, devolução, ajuste) guardam quanto ainda resta e até quando valem
      alter table orders add column if not exists cashback_cents integer not null default 0;
      create table if not exists loyalty_ledger (
        id bigint generated always as identity primary key,
        store_slug text not null,
        phone text not null,
        kind text not null check (kind in ('credito', 'uso', 'estorno', 'vencimento', 'ajuste')),
        amount_cents integer not null,
        remaining_cents integer not null default 0 check (remaining_cents >= 0),
        expires_at timestamptz,
        order_code text,
        reason text not null check (reason <> ''),
        actor text not null check (actor <> ''),
        lots jsonb,
        reversed_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index if not exists loyalty_ledger_phone on loyalty_ledger (store_slug, phone, id);
      create index if not exists loyalty_ledger_order on loyalty_ledger (store_slug, order_code);
      create unique index if not exists loyalty_ledger_credit on loyalty_ledger (store_slug, order_code) where kind = 'credito' and reversed_at is null;
      alter table loyalty_ledger enable row level security;

      -- roleta de prêmios: um registro por giro; o prêmio fica ligado ao telefone até ser usado ou vencer
      alter table orders add column if not exists prize_cents integer not null default 0;
      alter table orders add column if not exists loyalty jsonb;
      create table if not exists roulette_spins (
        id bigint generated always as identity primary key,
        store_slug text not null,
        phone text not null,
        wheel text not null check (wheel in ('novo', 'cliente')),
        prize jsonb not null,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null,
        used_order text,
        used_at timestamptz,
        used_discount_cents integer
      );
      create index if not exists roulette_spins_phone on roulette_spins (store_slug, phone, id);
      create index if not exists roulette_spins_order on roulette_spins (store_slug, used_order);
      create index if not exists roulette_spins_date on roulette_spins (store_slug, created_at);
      alter table roulette_spins enable row level security;

      -- página de vendas do Fornum: contatos interessados (vão para o CRM da Ué Digital)
      create table if not exists vendas_leads (
        id bigint generated always as identity primary key,
        criado_em timestamptz not null default now(),
        nome text not null,
        whatsapp text not null,
        email text not null default '',
        restaurante text not null default '',
        cidade text not null default '',
        sistema_atual text not null default '',
        pedidos_mes text not null default '',
        utm jsonb,
        pagina text not null default '',
        consentimento_em timestamptz not null default now(),
        consentimento_texto text not null,
        status text not null default 'pendente' check (status in ('pendente', 'enviado')),
        tentativas integer not null default 0,
        ultimo_erro text,
        enviado_em timestamptz,
        proxima_tentativa timestamptz not null default now()
      );
      alter table vendas_leads add column if not exists plano text not null default '';
      create index if not exists vendas_leads_fila on vendas_leads (proxima_tentativa) where status = 'pendente';
      alter table vendas_leads enable row level security;

      -- comandas das mesas. Cada rodada é um pedido (orders.tab_id), que a cozinha e o gestor já sabem mostrar
      create table if not exists table_tabs (
        id bigint generated always as identity primary key,
        store_slug text not null,
        table_number integer not null check (table_number > 0),
        guests integer not null check (guests between 1 and 30),
        status text not null default 'aberta' check (status in ('aberta', 'fechada', 'cancelada')),
        opened_at timestamptz not null default now(),
        opened_by text not null,
        bill_requested_at timestamptz,
        closed_at timestamptz,
        closed_by text,
        method text,
        subtotal_cents integer,
        fee_cents integer,
        total_cents integer
      );
      -- uma comanda aberta por mesa
      create unique index if not exists table_tabs_one_open on table_tabs (store_slug, table_number) where status = 'aberta';
      alter table table_tabs enable row level security;
      alter table orders add column if not exists tab_id bigint;
      alter table orders add column if not exists table_number integer;
      create index if not exists orders_tab on orders (tab_id) where tab_id is not null;
      -- o recebimento da mesa entra no caixa uma vez só
      alter table cash_entries add column if not exists tab_id bigint;
      create unique index if not exists cash_entries_tab on cash_entries (tab_id) where tab_id is not null;
      do $$ begin
        if not exists (select 1 from pg_constraint where conname = 'orders_type_check' and conrelid = 'orders'::regclass and pg_get_constraintdef(oid) like '%mesa%') then
          alter table orders drop constraint if exists orders_type_check;
          alter table orders add constraint orders_type_check check (type in ('delivery', 'retirada', 'mesa'));
        end if;
      end $$;
      `;
const SCHEMA_VERSION = createHash("sha256").update(SCHEMA).digest("hex").slice(0, 16);

async function schemaIsCurrent(sql: Sql): Promise<boolean> {
  try {
    const r = await sql`select version from fornum_schema where id = 1`;
    return r[0]?.version === SCHEMA_VERSION;
  } catch {
    return false; // tabela ainda não existe
  }
}
