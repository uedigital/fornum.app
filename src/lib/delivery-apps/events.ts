// Eventos do Open Delivery (webhook e polling): grava (dedupe pelo eventId), processa e só então confirma (ACK).
// Só no servidor. Mesmo desenho de lib/ifood/events.ts.

import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { ready } from "@/lib/db";
import { resaleCategories } from "@/lib/data/finance";
import { FINANCE_DEFAULT, getFlags } from "@/lib/data/flags";
import { loadMenu } from "@/lib/data/menu";
import { setOrderStatus } from "@/lib/data/orders";
import { secretsPlace, systemSecret } from "@/lib/data/secrets";
import { mapsOn, routeKm, storeOrigin } from "@/lib/geo";
import { autoReadyAt, liveIfood } from "@/lib/ifood/info";
import { obj, str } from "@/lib/ifood/map";
import type { IfoodInfo, OrderStatus } from "@/lib/types";
import { APP_NAME, type OdAppId } from "./apps";
import { openDelivery } from "./client";
import { odConfig, odOn, pollMinMs } from "./config";
import { mapOrder } from "./map";

/** Cerca de 10 minutos de tentativas com o polling a cada 30 s; depois disso, só pelo botão Reprocessar. */
const MAX_ATTEMPTS = 20;

/** Todos os tipos: o que não for pedido no polling é confirmado sozinho pela 99Food e some. */
export const EVENT_TYPES = [
  "CREATED", "CONFIRMED", "READY_FOR_PICKUP", "DISPATCHED", "DELIVERED", "CONCLUDED", "CANCELLATION_REQUESTED",
  "CANCELLATION_REQUEST_DENIED", "CANCELLED", "ORDER_CANCELLATION_REQUEST", "CANCELLED_DENIED",
];

interface Link { store_slug: string; shop_id: string; auto_accept: boolean }
interface EventRow { id: string; type: string; order_id: string; store_slug: string; payload: unknown }
interface OrderRef { code: string; status: OrderStatus; external: IfoodInfo }

/** Loja dona de um aviso de webhook: pelo merchant.id visto nos pedidos ou pelo AppShopId. */
export async function storeOfMerchant(app: OdAppId, merchantId: string): Promise<string | null> {
  const sql = await ready();
  if (!sql || !merchantId) return null;
  const [r] = await sql<{ store_slug: string }[]>`
    select store_slug from od_stores where app = ${app} and (merchant_id = ${merchantId} or shop_id = ${merchantId}) limit 1`;
  return r?.store_slug ?? null;
}

/** Grava os eventos de uma loja; repetido não entra de novo. Se o banco falhar, estoura (sem ACK). */
export async function recordEvents(app: OdAppId, storeSlug: string, events: unknown[]) {
  const sql = await ready();
  if (!sql) throw new Error("sem_banco");
  const got: { id: string; orderId: string; eventType: string }[] = [];
  for (const raw of events) {
    const e = obj(raw);
    const id = str(e.eventId, 100);
    const orderId = str(e.orderId, 100);
    const type = str(e.eventType, 60).toUpperCase();
    if (!id || !orderId || !type) continue;
    const at = !Number.isNaN(Date.parse(str(e.createdAt))) ? new Date(str(e.createdAt)) : new Date();
    await sql`
      insert into od_events (app, id, type, order_id, store_slug, payload, event_at)
      values (${app}, ${id}, ${type}, ${orderId}, ${storeSlug}, ${sql.json(e as never)}, ${at})
      on conflict (app, id) do nothing`;
    got.push({ id, orderId, eventType: type });
  }
  return got;
}

async function findOrder(app: OdAppId, store: string, externalId: string): Promise<OrderRef | null> {
  const sql = (await ready())!;
  const [r] = await sql<OrderRef[]>`
    select code, status, external from orders where origin = ${app} and external_id = ${externalId} and store_slug = ${store}`;
  return r ?? null;
}

export async function patchInfo(store: string, code: string, patch: Partial<IfoodInfo>) {
  const sql = (await ready())!;
  await sql`update orders set external = external || ${sql.json(patch as never)}, updated_at = now() where store_slug = ${store} and code = ${code}`;
}

const RANK: Record<OrderStatus, number> = { analise: 0, preparo: 1, pronto: 2, entrega: 3, finalizado: 4, cancelado: 5 };

export async function markDelivered(app: OdAppId, store: string, code: string) {
  const sql = (await ready())!;
  await sql`update orders set delivered_at = coalesce(delivered_at, now()), delivery_proof = coalesce(delivery_proof, ${`pedido ${APP_NAME[app]}`})
    where store_slug = ${store} and code = ${code} and courier_id is not null`;
}

/** Pode repetir sem estragar: o status só anda para a frente. */
async function apply(app: OdAppId, store: string, externalId: string, e: Pick<EventRow, "type" | "payload">) {
  const now = await findOrder(app, store, externalId);
  if (!now) return;
  const name = APP_NAME[app];
  const forward = async (to: OrderStatus, courierId?: string | null) => {
    if (now.status === "cancelado" || RANK[now.status] >= RANK[to]) return false;
    await setOrderStatus(store, now.code, to, courierId);
    return true;
  };
  switch (e.type) {
    case "CONFIRMED":
      await forward("preparo");
      return;
    case "READY_FOR_PICKUP":
      await forward("pronto");
      return;
    case "DISPATCHED":
      await forward("entrega", now.external.courierId);
      return;
    case "DELIVERED":
    case "CONCLUDED":
      if (now.status !== "cancelado") await patchInfo(store, now.code, { concluded: true });
      if (await forward("finalizado")) {
        await patchInfo(store, now.code, { waiting: null, cancelRequest: false });
        await markDelivered(app, store, now.code);
      }
      return;
    case "CANCELLED": {
      if (now.status === "cancelado") return;
      const p = obj(e.payload);
      const why = str(obj(p.metadata).reason ?? p.reason) || now.external.cancelReason || `Cancelado pela ${name}`;
      await patchInfo(store, now.code, { waiting: null, notice: null, cancelRequest: false, cancelReason: why });
      await setOrderStatus(store, now.code, "cancelado");
      return;
    }
    case "ORDER_CANCELLATION_REQUEST":
      if (now.status === "cancelado" || now.status === "finalizado") return;
      await patchInfo(store, now.code, { cancelRequest: true, notice: `A ${name} pediu o cancelamento deste pedido. Aceite ou recuse.` });
      return;
    case "CANCELLATION_REQUEST_DENIED":
    case "CANCELLED_DENIED":
      if (now.status === "cancelado") return;
      await patchInfo(store, now.code, { waiting: null, cancelRequest: false, cancelReason: null, notice: `A ${name} não cancelou o pedido. Ele segue valendo.` });
      return;
    // CANCELLATION_REQUESTED: só diz que o pedido de cancelamento está em análise
  }
}

/** Código no Fornum: 99-<número da 99Food>. O número se repete com o tempo. */
async function insertOrder(app: OdAppId, store: string, externalId: string, m: ReturnType<typeof mapOrder>, km: number | null) {
  const sql = (await ready())!;
  const prefix = odConfig(app)!.codePrefix;
  for (let i = 1; i <= 50; i++) {
    const code = `${prefix}-${m.info.displayId}${i > 1 ? `-${i}` : ""}`;
    try {
      await sql`
        insert into orders (store_slug, code, customer_id, customer_name, customer_phone, type, address, distance_km, delivery_fee_cents,
          items, total_cents, payment_method, payment_status, change_for_cents, status, promised_min, scheduled_for, origin, created_at,
          external_id, external_display_id, external)
        values (${store}, ${code}, ${null}, ${m.customerName}, ${m.customerPhone}, ${m.type}, ${m.address}, ${km}, ${m.deliveryFeeCents},
          ${sql.json(m.lines as never)}, ${m.totalCents}, ${m.method}, ${m.paymentStatus}, ${m.changeForCents}, 'analise', ${m.promisedMin},
          ${m.scheduledFor}, ${app}, ${m.createdAt}, ${externalId}, ${m.info.displayId}, ${sql.json(m.info as never)})
        on conflict (origin, external_id) where external_id is not null do nothing`;
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  throw new Error("Não deu para gerar um código para o pedido.");
}

async function created(app: OdAppId, e: EventRow, link: Link) {
  const sql = (await ready())!;
  const store = link.store_slug;
  const id = e.order_id;
  const api = openDelivery(app, link.shop_id);
  if (!(await findOrder(app, store, id))) {
    const menu = await loadMenu(store);
    const drinks = resaleCategories((await getFlags(store)).finance ?? FINANCE_DEFAULT, menu.categories);
    const m = mapOrder(app, await api.order(id), menu, drinks);
    let km: number | null = null;
    if (m.info.deliveredBy === "MERCHANT" && m.coords && mapsOn()) {
      try {
        const origin = await storeOrigin(store);
        if (origin) km = await routeKm(origin, { ...m.coords, formatted: m.address ?? "" });
      } catch (err) {
        console.error(`[${app}] distância`, err);
      }
    }
    await insertOrder(app, store, id, m, km);
    if (m.merchantId) await sql`update od_stores set merchant_id = ${m.merchantId} where app = ${app} and store_slug = ${store}`;
  }
  // eventos que chegaram antes do pedido existir
  const later = await sql<EventRow[]>`
    select id, type, order_id, store_slug, payload from od_events where app = ${app} and order_id = ${id} and type <> 'CREATED' order by event_at, received_at`;
  for (const ev of later) await apply(app, store, id, ev);
  const o = await findOrder(app, store, id);
  if (o && link.auto_accept && o.status === "analise" && !o.external.waiting) {
    try {
      await confirmOrder(app, link.shop_id, store, o.code);
    } catch (err) {
      console.error(`[${app}] aceite automático`, err);
      await patchInfo(store, o.code, { notice: "Não deu para aceitar automaticamente. Aceite pelo botão." });
    }
  }
}

/** Aceita na plataforma e passa para Em preparo (o 202 já vale; o evento CONFIRMED só repete). */
export async function confirmOrder(app: OdAppId, shopId: string, store: string, code: string) {
  const sql = (await ready())!;
  const [o] = await sql<{ external_id: string; created_at: Date }[]>`
    select external_id, created_at from orders where store_slug = ${store} and code = ${code} and origin = ${app}`;
  await openDelivery(app, shopId).confirm(o.external_id, o.created_at.toISOString(), code);
  await patchInfo(store, code, { notice: null });
  await setOrderStatus(store, code, "preparo", null, { from: "analise" });
}

async function handle(app: OdAppId, e: EventRow) {
  const sql = (await ready())!;
  const [link] = await sql<Link[]>`select store_slug, shop_id, auto_accept from od_stores where app = ${app} and store_slug = ${e.store_slug}`;
  // loja desvinculada: só registra
  if (e.type === "CREATED") {
    if (link) await created(app, e, link);
  } else await apply(app, e.store_slug, e.order_id, e);
}

/** Processa o que está pendente, na ordem em que aconteceu. Cada evento é reservado antes. */
export async function processPending(app: OdAppId, limit = 50) {
  const sql = await ready();
  if (!sql) return;
  const rows = await sql<{ id: string }[]>`
    select id from od_events
    where app = ${app} and processed_at is null and attempts < ${MAX_ATTEMPTS} and (claimed_until is null or claimed_until < now())
    order by event_at, (type <> 'CREATED'), received_at limit ${limit}`;
  for (const { id } of rows) {
    const [e] = await sql<EventRow[]>`
      update od_events set claimed_until = now() + interval '1 minute'
      where app = ${app} and id = ${id} and processed_at is null and (claimed_until is null or claimed_until < now())
      returning id, type, order_id, store_slug, payload`;
    if (!e) continue;
    try {
      await handle(app, e);
      await sql`update od_events set processed_at = now(), claimed_until = null, error = null where app = ${app} and id = ${id}`;
    } catch (err) {
      console.error(`[${app}] evento`, e.type, err);
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      await sql`update od_events set attempts = attempts + 1, claimed_until = null, error = ${msg} where app = ${app} and id = ${id}`;
    }
  }
}

/** Pronto automático: só nas lojas que ligaram (ready_min). Desligado por padrão. */
async function autoReady(app: OdAppId) {
  const sql = (await ready())!;
  const rows = await sql<{ store_slug: string; shop_id: string; code: string; external_id: string; external: IfoodInfo; status_log: { status: string; at: string }[]; scheduled_for: Date | null; ready_min: number; now: Date }[]>`
    select o.store_slug, s.shop_id, o.code, o.external_id, o.external, o.status_log, o.scheduled_for, s.ready_min, now() as now
    from orders o join od_stores s on s.store_slug = o.store_slug and s.app = o.origin
    where o.origin = ${app} and o.status = 'preparo' and s.ready_min is not null
      and (o.created_at > now() - interval '18 hours' or o.scheduled_for > now() - interval '6 hours')`;
  for (const o of rows) {
    const due = autoReadyAt(o.status_log, o.scheduled_for, o.external, o.ready_min);
    if (!due || due > o.now || liveIfood(o.external).waiting) continue;
    try {
      // avisa a plataforma antes: se falhar, fica em preparo e o próximo ciclo tenta de novo
      await openDelivery(app, o.shop_id).ready(o.external_id);
      await setOrderStatus(o.store_slug, o.code, "pronto", null, { from: "preparo", by: "automático" });
    } catch (e) {
      console.error(`[${app}] pronto automático`, o.code, e);
    }
  }
}

let lastCleanup = 0;

/** Busca os eventos de cada loja vinculada, grava, processa e confirma o recebimento. */
export async function runPolling(app: OdAppId): Promise<{ skipped?: string; received?: number; acked?: number; failed?: number }> {
  if (!odOn(app)) return { skipped: "sem credenciais" };
  const sql = await ready();
  if (!sql) return { skipped: "sem banco" };
  const links = await sql<Link[]>`select store_slug, shop_id, auto_accept from od_stores where app = ${app}`;
  if (!links.length) return { skipped: "nenhuma loja vinculada" };
  // um ciclo por vez, para todos os servidores juntos
  const turn = await sql`
    insert into od_state (key, at) values (${`poll_${app}`}, now())
    on conflict (key) do update set at = now() where od_state.at <= now() - make_interval(secs => ${pollMinMs(app, 25_000) / 1000})
    returning 1`;
  if (!turn.length) return { skipped: "consultado há pouco" };
  let received = 0;
  let acked = 0;
  let failed = 0;
  // o que não recebeu ACK continua voltando; a janela cobre o que ficou para trás
  const from = new Date(Date.now() - 24 * 3_600_000);
  for (const link of links) {
    try {
      const api = openDelivery(app, link.shop_id);
      const got = await recordEvents(app, link.store_slug, await api.poll(EVENT_TYPES, from));
      received += got.length;
      await processPending(app);
      if (!got.length) continue;
      const open = new Set((await sql<{ id: string }[]>`
        select id from od_events where app = ${app} and id in ${sql(got.map((g) => g.id))} and processed_at is null and attempts < ${MAX_ATTEMPTS}`).map((r) => r.id));
      const ack = got.filter((g) => !open.has(g.id)).map((g) => ({ id: g.id, orderId: g.orderId, eventType: g.eventType }));
      if (ack.length) await api.ack(ack);
      acked += ack.length;
    } catch (e) {
      // uma loja com problema não segura as outras
      failed++;
      console.error(`[${app}] polling`, link.store_slug, e);
    }
  }
  // o que veio só por webhook também precisa ser processado, mesmo se a busca falhar
  await processPending(app);
  await autoReady(app).catch((e) => console.error(`[${app}] pronto automático`, e));
  if (Date.now() - lastCleanup > 3_600_000) {
    lastCleanup = Date.now();
    await sql`delete from od_events where received_at < now() - interval '90 days'`.catch(() => undefined);
  }
  return { received, acked, failed };
}

const lastBoardPoll: Partial<Record<OdAppId, number>> = {};
/** Reserva para quando o pg_cron não está ligado: o quadro ou a cozinha abertos puxam os eventos (30 s). */
export function odOnBoardPoll(app: OdAppId) {
  if (!odOn(app) || Date.now() - (lastBoardPoll[app] ?? 0) < pollMinMs(app, 30_000)) return;
  lastBoardPoll[app] = Date.now();
  try {
    after(() => runPolling(app).then(() => undefined, (e) => console.error(`[${app}] polling`, e)));
  } catch {
    /* fora de uma requisição: deixa para o próximo ciclo */
  }
}

/** pg_cron chama /api/<app>/polling a cada 30 s enquanto houver loja vinculada. */
const jobOk = new Set<OdAppId>();
export async function ensureOdJob(app: OdAppId): Promise<{ on: boolean; why?: string }> {
  if (jobOk.has(app)) return { on: true };
  if (!odOn(app)) return { on: false, why: "sem as credenciais do app" };
  const sql = await ready();
  if (!sql) return { on: false, why: "sem banco" };
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (process.env.FORNUM_DOMAIN ? `www.${process.env.FORNUM_DOMAIN}` : null);
  if (process.env.VERCEL_ENV !== "production" || !host) return { on: false, why: "só no endereço de produção" };
  const [linked] = await sql`select 1 from od_stores where app = ${app} limit 1`;
  if (!linked) return { on: false, why: "nenhuma loja vinculada" };
  if ((await secretsPlace()) !== "vault") return { on: false, why: "o Vault do Supabase não respondeu" };
  if (!(await systemSecret(`cron_${app}`))) return { on: false, why: "não deu para guardar a chave interna" };
  try {
    await sql`create extension if not exists pg_net`;
    await sql`create extension if not exists pg_cron`;
    const url = `https://${host}/api/${app}/polling`;
    const job = `select net.http_post(
        url := '${url.replace(/'/g, "")}',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fornum:_sistema:cron_${app}')),
        body := '{}'::jsonb)
      where exists (select 1 from public.od_stores where app = '${app}')`;
    await sql`select cron.schedule(${`fornum-${app}`}, '30 seconds', ${job})`;
    jobOk.add(app);
    return { on: true };
  } catch (e) {
    return { on: false, why: e instanceof Error ? e.message.slice(0, 160) : "erro ao ligar" };
  }
}

export async function cronAllowed(app: OdAppId, auth: string | null): Promise<boolean> {
  if (!auth?.startsWith("Bearer ")) return false;
  const secret = await systemSecret(`cron_${app}`);
  if (!secret) return false;
  const a = Buffer.from(auth.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
