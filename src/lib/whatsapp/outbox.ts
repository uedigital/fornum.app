// Fila de saída do WhatsApp (avisos do pedido, campanhas, atendente e confirmação do descadastro), no mesmo molde
// da fila de conversões: reserva com "for update skip locked", espera crescente, envio depois da resposta,
// reforço enquanto o quadro está aberto e pg_cron do Supabase. Só no servidor.

import { after } from "next/server";
import { marcarHandoff } from "@/lib/atendente/dados";
import { ready } from "@/lib/db";
import { getCurrentStore } from "@/lib/data";
import { getSecret, secretsPlace, systemSecret } from "@/lib/data/secrets";
import { preview, touchContact, upsertContact } from "./contacts";
import { graph, GraphError, retryable, waOn } from "./graph";
import { waNumber } from "./phone";
import { fill, NOTICES, TOKEN_KEY, type NoticeKind } from "./templates";

const MAX_ATTEMPTS = 8;
const BACKOFF_MIN = [1, 5, 15, 60, 180, 360, 720, 1440];
/** Intervalo entre envios (o número em coexistência aguenta 20 por segundo; o Fornum usa bem menos). */
const pace = () => Number(process.env.WHATSAPP_PACE_MS ?? 100);

/** Pedido mudou de coluna: enfileira o aviso, se for do cardápio ou do telefone, com o modelo aprovado e o aviso ligado. */
export async function queueOrderNotice(store: string, code: string, status: string) {
  try {
    if (!waOn()) return;
    const sql = await ready();
    if (!sql) return;
    // pedido cancelado ou encerrado: o aviso que ainda não saiu perdeu o sentido
    if (status === "cancelado" || status === "finalizado") {
      await sql`update wa_outbox set status = 'cancelado', last_error = 'O pedido mudou antes do envio' where store_slug = ${store} and order_code = ${code} and status = 'pendente'`;
    }
    const [o] = await sql<{ origin: string; type: string; status: string; customer_name: string; customer_phone: string; payment_status: string; status_log: { status: string }[] }[]>`
      select origin, type, status, customer_name, customer_phone, payment_status, status_log from orders where store_slug = ${store} and code = ${code}`;
    if (!o || (o.origin !== "cardapio" && o.origin !== "telefone") || !["aprovado", "na_entrega"].includes(o.payment_status)) return;
    const passed = (s: string) => o.status_log.some((l) => l.status === s);
    const kind: NoticeKind | null =
      status === "preparo" && !passed("pronto") && !passed("entrega") ? "pedido_confirmado"
      : status === "entrega" && o.type === "delivery" ? "pedido_saiu"
      : status === "pronto" && o.type === "retirada" ? "pedido_pronto"
      : status === "cancelado" ? "pedido_cancelado" : null;
    if (!kind) return;
    const phone = waNumber(o.customer_phone);
    if (!phone) return;
    const notice = NOTICES.find((n) => n.kind === kind)!;
    const [ok] = await sql`
      select 1 from wa_accounts a join wa_templates t on t.store_slug = a.store_slug and t.name = ${notice.name} and t.status = 'APPROVED'
      where a.store_slug = ${store} and a.status <> 'desconectado' and coalesce((a.notices->>${kind}::text)::boolean, true)`;
    if (!ok) return;
    const params = [o.customer_name.trim().split(/\s+/)[0] || "cliente", code, (await getCurrentStore()).name];
    // aviso velho não interessa a ninguém: desiste depois de 3 horas
    await sql`
      insert into wa_outbox (store_slug, kind, dedupe, phone, template_name, params, order_code, expires_at)
      values (${store}, 'aviso', ${`${code}:${kind}`}, ${phone}, ${notice.name}, ${sql.json(params)}, ${code}, now() + interval '3 hours')
      on conflict (store_slug, dedupe) do nothing`;
    soon();
  } catch (e) {
    console.error("[whatsapp] aviso do pedido", e);
  }
}

export function soon() {
  try {
    after(() => flushWhatsApp(20));
  } catch {
    void flushWhatsApp(20).catch((e) => console.error("[whatsapp] fila", e));
  }
}

interface Row {
  id: string; store_slug: string; kind: "aviso" | "campanha" | "descadastro" | "atendente"; phone: string; template_name: string | null; params: string[];
  text: string | null; order_code: string | null; campaign_id: string | null; customer_id: string | null; attempts: number; expired: boolean;
}

let lastCleanup = 0;
/** Prazo da política de privacidade: conversas por 12 meses. Quem pediu para sair continua marcado. */
async function cleanup() {
  if (Date.now() - lastCleanup < 3_600_000) return;
  lastCleanup = Date.now();
  const sql = (await ready())!;
  const run = (q: PromiseLike<unknown>) => Promise.resolve(q).catch((e) => console.error("[whatsapp] limpeza", e));
  await run(sql`delete from wa_messages where at < now() - interval '12 months'`);
  await run(sql`delete from wa_outbox where created_at < now() - interval '12 months' and status <> 'pendente'`);
  await run(sql`delete from wa_campaigns where scheduled_at < now() - interval '12 months'`);
  await run(sql`update wa_contacts set last_text = null, last_message_at = null, unread = 0 where last_message_at < now() - interval '12 months'`);
  await run(sql`delete from wa_contacts c where opted_out_at is null and coalesce(last_message_at, created_at) < now() - interval '12 months'
    and not exists (select 1 from wa_messages m where m.contact_id = c.id)`);
  await run(sql`delete from wa_events where received_at < now() - interval '30 days'`);
}

export async function flushWhatsApp(limit = 40, store?: string): Promise<{ sent: number; failed: number }> {
  const sql = await ready();
  if (!sql || !waOn()) return { sent: 0, failed: 0 };
  await cleanup();
  const rows = [...(await sql<Row[]>`
    update wa_outbox set next_try_at = now() + interval '10 minutes'
    where id in (
      select id from wa_outbox o
      where status = 'pendente' and next_try_at <= now() ${store ? sql`and store_slug = ${store}` : sql``}
        -- resposta do atendente sai em ordem: não passa na frente de uma anterior que está saindo ou esperando
        and not (kind = 'atendente' and exists (select 1 from wa_outbox p where p.store_slug = o.store_slug and p.phone = o.phone
          and p.kind = 'atendente' and p.status = 'pendente' and p.id < o.id and p.next_try_at > now()))
      order by (kind = 'campanha'), next_try_at, id limit ${limit} for update skip locked)
    returning *, coalesce(expires_at < now(), false) as expired`)];
  let sent = 0;
  let failed = 0;
  // o update devolve sem ordem: avisos primeiro
  rows.sort((a, b) => Number(a.kind === "campanha") - Number(b.kind === "campanha") || Number(a.id) - Number(b.id));
  // conversa em que uma resposta do atendente falhou: as seguintes esperam
  const presas = new Map<string, number>();
  for (const [i, r] of rows.entries()) {
    const atras = r.kind === "atendente" ? presas.get(r.phone) : undefined;
    if (atras !== undefined) {
      await sql`update wa_outbox set next_try_at = now() + make_interval(mins => ${atras}) where id = ${r.id} and status = 'pendente'`;
      continue;
    }
    if (i) await new Promise((done) => setTimeout(done, pace()));
    try {
      const skip = r.expired ? "Passou do prazo do aviso" : r.kind === "campanha" ? await blocked(r) : null;
      if (skip) {
        await sql`update wa_outbox set status = 'cancelado', last_error = ${skip} where id = ${r.id}`;
        continue;
      }
      await send(r);
      sent++;
    } catch (e) {
      failed++;
      const attempts = r.attempts + 1;
      // campanha sem resposta da Meta: pode ter saído, então não repete (melhor faltar do que mandar duas vezes)
      const again = retryable(e) && !(r.kind === "campanha" && !(e instanceof GraphError));
      const give = !again || attempts >= MAX_ATTEMPTS;
      const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
      await sql`update wa_outbox set status = ${give ? "erro" : "pendente"}, attempts = ${attempts}, last_error = ${(e instanceof Error ? e.message : String(e)).slice(0, 400)},
        next_try_at = now() + make_interval(mins => ${wait}) where id = ${r.id}`;
      if (r.kind === "atendente") {
        if (!give) presas.set(r.phone, wait);
        else await semResposta(r).catch((x) => console.error("[whatsapp] atendente", x));
      }
    }
  }
  return { sent, failed };
}

/** A resposta do atendente não saiu de jeito nenhum: a conversa vai para uma pessoa. */
async function semResposta(r: Row) {
  const sql = (await ready())!;
  const [c] = await sql<{ id: number }[]>`select id::int as id from atendente_conversas where store_slug = ${r.store_slug} and canal = 'whatsapp' and wa_id = ${r.phone}`;
  if (c) await marcarHandoff(c.id, "A resposta do atendente não foi entregue pelo WhatsApp");
}

/** Na hora de enviar a campanha, o aceite é conferido de novo (a pessoa pode ter saído depois do agendamento). */
async function blocked(r: Row): Promise<string | null> {
  const sql = (await ready())!;
  const [ok] = await sql`
    select 1 from customers c where c.id = ${r.customer_id} and c.marketing_opt_in
      and not exists (select 1 from wa_contacts w where w.store_slug = c.store_slug and w.opted_out_at is not null and w.phone_key = left(c.phone, 2) || right(c.phone, 8))`;
  return ok ? null : "A pessoa não aceita mais promoções";
}

async function send(r: Row) {
  const sql = (await ready())!;
  const [a] = await sql<{ phone_number_id: string }[]>`select phone_number_id from wa_accounts where store_slug = ${r.store_slug} and status <> 'desconectado'`;
  const token = await getSecret(r.store_slug, TOKEN_KEY);
  if (!a || !token) throw new GraphError("WhatsApp desconectado.", null, 409);
  let body: object;
  let text = r.text ?? "";
  if (r.template_name) {
    const [t] = await sql<{ body: string; status: string }[]>`select body, status from wa_templates where store_slug = ${r.store_slug} and name = ${r.template_name}`;
    if (t?.status !== "APPROVED") throw new GraphError("O modelo não está aprovado pela Meta.", 132001, 400);
    text = fill(t.body, r.params);
    body = {
      type: "template",
      template: { name: r.template_name, language: { code: "pt_BR" }, ...(r.params.length ? { components: [{ type: "body", parameters: r.params.map((p) => ({ type: "text", text: p })) }] } : {}) },
    };
  } else body = { type: "text", text: { body: text } };
  const res = await graph<{ messages?: { id: string }[] }>(`/${a.phone_number_id}/messages`, {
    token, body: { messaging_product: "whatsapp", recipient_type: "individual", to: r.phone, ...body },
  });
  const wamid = res.messages?.[0]?.id ?? null;
  await sql`update wa_outbox set status = 'enviado', attempts = attempts + 1, sent_at = now(), wamid = ${wamid}, last_error = null where id = ${r.id}`;
  await recordOutgoing(r.store_slug, r.phone, {
    wamid, text, type: r.template_name ? "template" : "text", orderCode: r.order_code, campaignId: r.campaign_id, source: r.kind === "atendente" ? "atendente" : "fornum",
  });
}

/** Grava na conversa o que o Fornum mandou (uma pessoa, um aviso ou o atendente). */
export async function recordOutgoing(store: string, phone: string, m: { wamid: string | null; text: string; type?: string; orderCode?: string | null; campaignId?: string | null; source?: "fornum" | "atendente" }) {
  const sql = (await ready())!;
  const contact = await upsertContact(store, phone);
  await sql`
    insert into wa_messages (store_slug, contact_id, wamid, direction, source, type, text, status, order_code, campaign_id)
    values (${store}, ${contact}, ${m.wamid}, 'out', ${m.source ?? "fornum"}, ${m.type ?? "text"}, ${m.text}, 'sent', ${m.orderCode ?? null}, ${m.campaignId ?? null})
    on conflict (wamid) do nothing`;
  await touchContact(contact, { at: new Date(), preview: preview("text", m.text), inbound: false });
}

/** Reenvio pelo Supabase: pg_cron chama o Fornum a cada minuto, só se houver algo na hora de sair. */
let jobOk = false;
export async function ensureRetryJob(): Promise<{ on: boolean; why?: string }> {
  if (jobOk) return { on: true };
  const sql = await ready();
  if (!sql) return { on: false, why: "sem banco" };
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (process.env.FORNUM_DOMAIN ? `www.${process.env.FORNUM_DOMAIN}` : null);
  if (process.env.VERCEL_ENV !== "production" || !host) return { on: false, why: "só no endereço de produção" };
  if ((await secretsPlace()) !== "vault") return { on: false, why: "o Vault do Supabase não respondeu" };
  if (!(await systemSecret("cron_whatsapp"))) return { on: false, why: "não deu para guardar a chave interna" };
  try {
    await sql`create extension if not exists pg_net`;
    await sql`create extension if not exists pg_cron`;
    const url = `https://${host}/api/whatsapp/enviar`;
    const job = `select net.http_post(
        url := '${url.replace(/'/g, "")}',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fornum:_sistema:cron_whatsapp')),
        body := '{}'::jsonb)
      where exists (select 1 from public.wa_outbox where status = 'pendente' and next_try_at <= now())
         or exists (select 1 from public.wa_events where processed_at is null and attempts < 10)
         or exists (select 1 from public.wa_messages where atendente_pendente and at < now() - interval '2 minutes')`;
    await sql`select cron.schedule('fornum-whatsapp', '* * * * *', ${job})`;
    jobOk = true;
    return { on: true };
  } catch (e) {
    return { on: false, why: e instanceof Error ? e.message.slice(0, 160) : "erro ao ligar" };
  }
}
