// API de Conversões do Meta e Events API do TikTok: a compra sai do servidor, além do pixel no navegador.
// Fila no Supabase (tabela conversion_events): cada compra entra uma vez por plataforma, com tentativas
// e registro do que a plataforma respondeu. O envio sai do servidor do Fornum na hora do pedido; o que falhar
// volta a ser tentado pelo Supabase (pg_cron chama o Fornum a cada minuto, só quando há algo pendente)
// e também quando o quadro de pedidos está aberto. Só no servidor.

import { createHash } from "node:crypto";
import { after } from "next/server";
import { ready } from "@/lib/db";
import { getFlags, marketingOf } from "./flags";
import { getSecret, secretsPlace, systemSecret } from "./secrets";
import { menuUrl } from "@/lib/store-url";
import { subdomainOf } from "@/lib/subdomain";

export type Platform = "meta" | "tiktok";
export const TOKEN_KEY: Record<Platform, string> = { meta: "meta_capi_token", tiktok: "tiktok_events_token" };
const GRAPH = () => process.env.META_GRAPH_BASE ?? "https://graph.facebook.com/v25.0";
const TIKTOK = () => process.env.TIKTOK_EVENTS_BASE ?? "https://business-api.tiktok.com/open_api/v1.3";
const MAX_ATTEMPTS = 8;
const BACKOFF_MIN = [1, 5, 15, 60, 180, 360, 720, 1440];

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const phoneBr = (v: string) => {
  const d = v.replace(/\D/g, "");
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
};

interface OrderRow {
  code: string;
  created_at: Date;
  total_cents: number;
  items: { name: string; qty: number; unitCents: number; pick?: { productId?: string } }[];
  ads: { fbp?: string; fbc?: string; ttp?: string; ttclid?: string; url?: string; ip?: string; ua?: string; consent?: boolean } | null;
  origin: string | null;
  payment_status: string;
  status: string;
  customer_id: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
}

/**
 * Compra confirmada (paga online, ou na entrega já enviada para a loja): entra na fila uma vez por plataforma.
 * Só para pedidos do cardápio e plataformas com pixel e token cadastrados. Os dados do cliente já entram com hash.
 */
export async function queuePurchase(storeSlug: string, code: string) {
  try {
    const sql = await ready();
    if (!sql) return;
    const flags = await getFlags(storeSlug);
    const mk = marketingOf(flags);
    const targets: Platform[] = [];
    if (mk.metaPixelId && (await getSecret(storeSlug, TOKEN_KEY.meta))) targets.push("meta");
    if (mk.tiktokPixelId && (await getSecret(storeSlug, TOKEN_KEY.tiktok))) targets.push("tiktok");
    if (!targets.length) return;
    const [o] = await sql<OrderRow[]>`
      select o.code, o.created_at, o.total_cents, o.items, o.ads, o.origin, o.payment_status, o.status, o.customer_id, c.email, c.first_name, c.last_name, c.phone
      from orders o left join customers c on c.id = o.customer_id
      where o.store_slug = ${storeSlug} and o.code = ${code}`;
    if (!o || (o.origin ?? "cardapio") !== "cardapio" || o.status === "cancelado" || !["aprovado", "na_entrega"].includes(o.payment_status)) return;
    // só quem aceitou os cookies no cardápio vai para o Meta e o TikTok
    if (o.ads?.consent !== true) return;
    const city = flags.address?.city ?? null;
    const state = flags.address?.state ?? null;
    const url = o.ads?.url ?? menuUrl(storeSlug, subdomainOf(storeSlug, flags), "https://www.fornum.com.br");
    const value = Math.round(o.total_cents) / 100;
    const items = (o.items ?? []).map((l) => ({ id: l.pick?.productId ?? l.name, name: l.name, qty: l.qty, price: l.unitCents / 100 }));
    const time = Math.floor(new Date(o.created_at).getTime() / 1000);
    const ph = o.phone ? phoneBr(o.phone) : null;
    for (const p of targets) {
      const payload =
        p === "meta"
          ? {
              event_name: "Purchase",
              event_time: time,
              event_id: o.code,
              action_source: "website",
              event_source_url: url,
              user_data: {
                ...(o.email ? { em: [sha(o.email.trim().toLowerCase())] } : {}),
                ...(ph ? { ph: [sha(ph)] } : {}),
                ...(o.first_name ? { fn: [sha(plain(o.first_name))] } : {}),
                ...(o.last_name ? { ln: [sha(plain(o.last_name))] } : {}),
                ...(city ? { ct: [sha(plain(city).replace(/[^a-z]/g, ""))] } : {}),
                ...(state ? { st: [sha(plain(state).replace(/[^a-z]/g, ""))] } : {}),
                country: [sha("br")],
                ...(o.customer_id ? { external_id: [sha(o.customer_id)] } : {}),
                ...(o.ads?.ip ? { client_ip_address: o.ads.ip } : {}),
                ...(o.ads?.ua ? { client_user_agent: o.ads.ua } : {}),
                ...(o.ads?.fbp ? { fbp: o.ads.fbp } : {}),
                ...(o.ads?.fbc ? { fbc: o.ads.fbc } : {}),
              },
              custom_data: {
                currency: "BRL",
                value,
                order_id: o.code,
                content_type: "product",
                content_ids: items.map((i) => i.id),
                contents: items.map((i) => ({ id: i.id, quantity: i.qty, item_price: i.price })),
                num_items: items.reduce((t, i) => t + i.qty, 0),
              },
            }
          : {
              event: "Purchase",
              event_time: time,
              event_id: o.code,
              user: {
                ...(o.email ? { email: sha(o.email.trim().toLowerCase()) } : {}),
                ...(ph ? { phone: sha(`+${ph}`) } : {}),
                ...(o.customer_id ? { external_id: sha(o.customer_id) } : {}),
                ...(o.ads?.ip ? { ip: o.ads.ip } : {}),
                ...(o.ads?.ua ? { user_agent: o.ads.ua } : {}),
                ...(o.ads?.ttclid ? { ttclid: o.ads.ttclid } : {}),
                ...(o.ads?.ttp ? { ttp: o.ads.ttp } : {}),
              },
              page: { url },
              properties: {
                currency: "BRL",
                value,
                order_id: o.code,
                content_type: "product",
                contents: items.map((i) => ({ content_id: i.id, content_name: i.name, quantity: i.qty, price: i.price })),
              },
            };
      await sql`
        insert into conversion_events (store_slug, platform, event_name, event_id, payload)
        values (${storeSlug}, ${p}, 'Purchase', ${o.code}, ${sql.json(payload as never)})
        on conflict (store_slug, platform, event_name, event_id) do nothing`;
    }
    soon();
  } catch (e) {
    console.error("[conversoes] fila", e);
  }
}

/** Envia logo depois da resposta ao cliente (não atrasa o pedido). Fora de uma requisição, envia já. */
function soon() {
  try {
    after(() => flushConversions(10));
  } catch {
    void flushConversions(10);
  }
}

interface QueueRow { id: number; store_slug: string; platform: Platform; event_id: string; payload: Record<string, unknown>; attempts: number }

/** Manda o que está pendente. Cada linha é reservada antes (duas chamadas ao mesmo tempo não mandam em dobro). */
let lastCleanup = 0;
export async function flushConversions(limit = 25, storeSlug?: string): Promise<{ sent: number; failed: number }> {
  const sql = await ready();
  if (!sql) return { sent: 0, failed: 0 };
  // prazo da política de privacidade: fila de conversões, IP, navegador e cookies de anúncio do pedido ficam 90 dias
  if (Date.now() - lastCleanup > 3_600_000) {
    lastCleanup = Date.now();
    await sql`delete from conversion_events where created_at < now() - interval '90 days'`.catch(() => undefined);
    await sql`update orders set ads = null where ads is not null and created_at < now() - interval '90 days'`.catch(() => undefined);
  }
  const rows = await sql<QueueRow[]>`
    update conversion_events set next_try_at = now() + interval '3 minutes'
    where id in (
      select id from conversion_events
      where status = 'pendente' and next_try_at <= now() ${storeSlug ? sql`and store_slug = ${storeSlug}` : sql``}
      order by id limit ${limit} for update skip locked)
    returning id, store_slug, platform, event_id, payload, attempts`;
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await sendOne(r).catch((e: unknown) => ({ ok: false, retry: true, error: e instanceof Error ? e.message : String(e), body: null }));
    const attempts = r.attempts + 1;
    if (res.ok) {
      sent++;
      await sql`update conversion_events set status = 'enviado', attempts = ${attempts}, sent_at = now(), last_error = null, response = ${sql.json((res.body ?? {}) as never)} where id = ${r.id}`;
    } else {
      failed++;
      const give = !res.retry || attempts >= MAX_ATTEMPTS;
      const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
      await sql`
        update conversion_events set status = ${give ? "erro" : "pendente"}, attempts = ${attempts}, last_error = ${res.error.slice(0, 500)},
          response = ${res.body ? sql.json(res.body as never) : null}, next_try_at = now() + make_interval(mins => ${wait})
        where id = ${r.id}`;
    }
  }
  return { sent, failed };
}

async function sendOne(r: QueueRow): Promise<{ ok: boolean; retry: boolean; error: string; body: unknown }> {
  const mk = marketingOf(await getFlags(r.store_slug));
  const token = await getSecret(r.store_slug, TOKEN_KEY[r.platform]);
  if (!token) return { ok: false, retry: false, error: "Token não cadastrado na aba Integrações.", body: null };
  if (r.platform === "meta") {
    if (!mk.metaPixelId) return { ok: false, retry: false, error: "Pixel do Meta não cadastrado.", body: null };
    const res = await fetch(`${GRAPH()}/${encodeURIComponent(mk.metaPixelId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [r.payload], access_token: token, ...(mk.metaTestCode ? { test_event_code: mk.metaTestCode } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { events_received?: number; error?: { message?: string; code?: number } } | null;
    if (res.ok && (body?.events_received ?? 0) > 0) return { ok: true, retry: false, error: "", body };
    // 4xx do Meta (token errado, pixel errado, dado inválido) não melhora tentando de novo; 429 e 5xx sim
    return { ok: false, retry: res.status === 429 || res.status >= 500 || body?.error?.code === 2, error: body?.error?.message ?? `Meta respondeu ${res.status}`, body };
  }
  if (!mk.tiktokPixelId) return { ok: false, retry: false, error: "Pixel do TikTok não cadastrado.", body: null };
  const res = await fetch(`${TIKTOK()}/event/track/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Access-Token": token },
    body: JSON.stringify({ event_source: "web", event_source_id: mk.tiktokPixelId, ...(mk.tiktokTestCode ? { test_event_code: mk.tiktokTestCode } : {}), data: [r.payload] }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
  if (res.ok && body?.code === 0) return { ok: true, retry: false, error: "", body };
  // 40100 limite de chamadas, 5xx instabilidade: tenta de novo; o resto é configuração
  const retry = res.status === 429 || res.status >= 500 || body?.code === 40100 || body?.code === 50000;
  return { ok: false, retry, error: body?.message ? `${body.message} (código ${body.code})` : `TikTok respondeu ${res.status}`, body };
}

export interface ConversionRow { platform: Platform; eventId: string; status: string; attempts: number; error: string | null; at: string; sentAt: string | null }

export async function recentConversions(storeSlug: string, limit = 15): Promise<ConversionRow[] | null> {
  const sql = await ready();
  if (!sql) return null;
  const rows = await sql<{ platform: Platform; event_id: string; status: string; attempts: number; last_error: string | null; created_at: Date; sent_at: Date | null }[]>`
    select platform, event_id, status, attempts, last_error, created_at, sent_at from conversion_events
    where store_slug = ${storeSlug} order by id desc limit ${limit}`;
  return rows.map((r) => ({ platform: r.platform, eventId: r.event_id, status: r.status, attempts: r.attempts, error: r.last_error, at: r.created_at.toISOString(), sentAt: r.sent_at?.toISOString() ?? null }));
}

/** Reenvio pelo Supabase: pg_cron chama o Fornum a cada minuto, só se houver algo pendente. */
let jobOk = false;
export async function ensureRetryJob(): Promise<{ on: boolean; why?: string }> {
  if (jobOk) return { on: true };
  const sql = await ready();
  if (!sql) return { on: false, why: "sem banco" };
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (process.env.FORNUM_DOMAIN ? `www.${process.env.FORNUM_DOMAIN}` : null);
  if (process.env.VERCEL_ENV !== "production" || !host) return { on: false, why: "só no endereço de produção" };
  if ((await secretsPlace()) !== "vault") return { on: false, why: "o Vault do Supabase não respondeu" };
  const secret = await systemSecret("cron_conversoes");
  if (!secret) return { on: false, why: "não deu para guardar a chave interna" };
  try {
    await sql`create extension if not exists pg_net`;
    await sql`create extension if not exists pg_cron`;
    const url = `https://${host}/api/conversoes/enviar`;
    const job = `select net.http_post(
        url := '${url.replace(/'/g, "")}',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fornum:_sistema:cron_conversoes')),
        body := '{}'::jsonb)
      where exists (select 1 from public.conversion_events where status = 'pendente' and next_try_at <= now())`;
    await sql`select cron.schedule('fornum-conversoes', '* * * * *', ${job})`;
    jobOk = true;
    return { on: true };
  } catch (e) {
    return { on: false, why: e instanceof Error ? e.message.slice(0, 160) : "erro ao ligar" };
  }
}

/** Confere a chave que o pg_cron manda. */
export async function cronAllowed(auth: string | null): Promise<boolean> {
  if (!auth?.startsWith("Bearer ")) return false;
  const secret = await systemSecret("cron_conversoes");
  if (!secret) return false;
  const a = Buffer.from(auth.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && (await import("node:crypto")).timingSafeEqual(a, b);
}

let lastPoll = 0;
/** Reenvio extra enquanto o quadro de pedidos está aberto (no máximo 1 vez por minuto por servidor). */
export function flushOnPoll(storeSlug: string) {
  if (Date.now() - lastPoll < 60_000) return;
  lastPoll = Date.now();
  try {
    after(() => flushConversions(10, storeSlug).then(() => undefined, () => undefined));
  } catch {
    /* fora de uma requisição: deixa para o próximo ciclo */
  }
}
