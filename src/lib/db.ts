// Banco do Fornum (Postgres do Supabase). Só no servidor.
// A Vercel cria POSTGRES_URL ao conectar o Supabase pela aba Storage.
// Sem a variável, as funções devolvem null e o protótipo segue com dados de exemplo.

import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;
const g = globalThis as typeof globalThis & { __fornumSql?: Sql; __fornumSchema?: Promise<void> };

export function db(): Sql | null {
  const url = process.env.POSTGRES_URL;
  if (!url) return null;
  if (!g.__fornumSql) {
    const local = /localhost|127\.0\.0\.1/.test(url);
    // pooler do Supabase (porta 6543) não aceita prepared statements
    // a Vercel põe parâmetros extras no endereço (sslmode, supa); o SSL vai pela opção abaixo
    g.__fornumSql = postgres(url.split("?")[0], { prepare: false, max: 3, idle_timeout: 20, ssl: local ? false : "require" });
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
  g.__fornumSchema ??= sql
    .unsafe(
      `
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
      alter table customers enable row level security;
      alter table orders enable row level security;
      `,
    )
    .then(() => undefined)
    .catch((e) => {
      g.__fornumSchema = undefined;
      throw e;
    });
  await g.__fornumSchema;
  return sql;
}
