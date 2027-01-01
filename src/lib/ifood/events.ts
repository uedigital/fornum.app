// Eventos do iFood: grava (dedupe pelo id), processa e só então confirma o recebimento (ACK).
// O estado oficial do pedido é o que chega nos eventos. Só no servidor.

import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { ready } from "@/lib/db";
import { resaleCategories } from "@/lib/data/finance";
import { FINANCE_DEFAULT, getFlags } from "@/lib/data/flags";
import { loadMenu } from "@/lib/data/menu";
import { setOrderStatus } from "@/lib/data/orders";
import { secretsPlace, systemSecret } from "@/lib/data/secrets";
import { mapsOn, routeKm, storeOrigin } from "@/lib/geo";
import type { IfoodAction, IfoodInfo, OrderStatus } from "@/lib/types";
import { acknowledge, fetchOrder, ifoodOn, orderAction, pollEvents } from "./client";
import { mapOrder } from "./map";
import { openDispute, settleDispute } from "./disputes";
import { autoReady } from "./ready";

/** Cerca de 10 minutos de tentativas com o polling a cada 30 s; depois disso, só pelo botão Reprocessar. */
const MAX_ATTEMPTS = 20;

const CODES: Record<string, string> = {
  PLACED: "PLC", CONFIRMED: "CFM", PREPARATION_STARTED: "PRS", READY_TO_PICKUP: "RTP", DISPATCHED: "DSP", CONCLUDED: "CON",
  CANCELLED: "CAN", CANCELLATION_REQUEST_FAILED: "CARF", HANDSHAKE_DISPUTE: "HSD", HANDSHAKE_SETTLEMENT: "HSS", KEEPALIVE: "KEEPALIVE",
};

interface RawEvent { id?: unknown; code?: unknown; fullCode?: unknown; orderId?: unknown; merchantId?: unknown; createdAt?: unknown; metadata?: unknown }

export function eventCode(e: { code?: unknown; fullCode?: unknown }): string {
  const code = String(e.code ?? "").toUpperCase();
  const full = String(e.fullCode ?? "").toUpperCase();
  return CODES[full] ?? CODES[code] ?? (code || full);
}

/** Grava os eventos; repetido não entra de novo. Devolve os ids recebidos. Se o banco falhar, estoura (sem ACK). */
export async function recordEvents(events: unknown[]): Promise<string[]> {
  const sql = await ready();
  if (!sql) throw new Error("sem_banco");
  const ids: string[] = [];
  for (const raw of events) {
    const e = (raw ?? {}) as RawEvent;
    const code = eventCode(e);
    if (typeof e.id !== "string" || !e.id || code === "KEEPALIVE") {
      // KEEPALIVE não tem o que processar, mas também entra no ACK do polling
      if (typeof e.id === "string" && e.id) ids.push(e.id);
      continue;
    }
    const at = typeof e.createdAt === "string" && !Number.isNaN(Date.parse(e.createdAt)) ? new Date(e.createdAt) : new Date();
    await sql`
      insert into ifood_events (id, code, order_id, merchant_id, payload, event_at)
      values (${e.id}, ${code.slice(0, 60)}, ${typeof e.orderId === "string" ? e.orderId : null}, ${typeof e.merchantId === "string" ? e.merchantId : null}, ${sql.json(e as never)}, ${at})
      on conflict (id) do nothing`;
    ids.push(e.id);
  }
  return ids;
}

interface EventRow { id: string; code: string; order_id: string | null; merchant_id: string | null; payload: RawEvent }
interface Link { store_slug: string; auto_accept: boolean }
interface OrderRef { code: string; status: OrderStatus; external: IfoodInfo; courier_id: string | null }

async function findOrder(externalId: string): Promise<(OrderRef & { store_slug: string }) | null> {
  const sql = (await ready())!;
  const [r] = await sql<(OrderRef & { store_slug: string })[]>`
    select store_slug, code, status, external, courier_id from orders where origin = 'ifood' and external_id = ${externalId}`;
  return r ?? null;
}

async function patchInfo(store: string, code: string, patch: Partial<IfoodInfo>) {
  const sql = (await ready())!;
  await sql`update orders set external = external || ${sql.json(patch as never)}, updated_at = now() where store_slug = ${store} and code = ${code}`;
}

/** Ação aceita pelo iFood (202): o pedido fica "aguardando" até o evento chegar. */
export async function markWaiting(store: string, code: string, action: IfoodAction) {
  await patchInfo(store, code, { waiting: { action, at: Date.now() }, notice: null });
}

const RANK: Record<OrderStatus, number> = { analise: 0, preparo: 1, pronto: 2, entrega: 3, finalizado: 4, cancelado: 5 };

function cancelReason(metadata: unknown): string {
  const m = (metadata ?? {}) as Record<string, unknown>;
  const v = m.reason ?? m.CANCEL_REASON ?? m.cancelReason ?? m.cancellationReason ?? m.reason_description ?? m.details;
  return typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : "Cancelado pelo iFood";
}

/** Aplica um evento de andamento num pedido que já existe. Pode repetir sem estragar: o status só anda para a frente. */
async function apply(e: Pick<EventRow, "code" | "payload">, o: OrderRef & { store_slug: string }) {
  const store = o.store_slug;
  const sql = (await ready())!;
  const current = async () => (await sql<OrderRef[]>`select code, status, external, courier_id from orders where store_slug = ${store} and code = ${o.code}`)[0];
  const now = await current();
  if (!now) return;
  const waiting = now.external.waiting?.action;
  const done = async (action: IfoodAction) => {
    if (waiting === action) await patchInfo(store, o.code, { waiting: null });
  };
  // o iFood já sabe que está pronto: tira o aviso e encerra as tentativas
  const informed = async () => {
    const r = now.external.ready;
    if (r?.failed) await patchInfo(store, o.code, { ready: { ...r, failed: false, sending: false } });
  };
  const forward = async (to: OrderStatus, courierId?: string | null) => {
    if (now.status === "cancelado" || RANK[now.status] >= RANK[to]) return false;
    await setOrderStatus(store, o.code, to, courierId);
    return true;
  };
  switch (e.code) {
    case "CFM":
    case "PRS":
      await done("confirm");
      await forward("preparo");
      return;
    case "RTP":
      await done("confirm");
      await done("readyToPickup");
      await informed();
      await forward("pronto");
      return;
    case "DSP":
      await done("dispatch");
      await informed();
      // com o entregador do iFood não há motoboy da loja: courierId vem vazio e fica fora do acerto
      await forward("entrega", now.external.courierId);
      return;
    case "CON":
      await informed();
      // vale também para o que a loja ou o motoboy já tinham finalizado
      if (now.status !== "cancelado") await patchInfo(store, o.code, { concluded: true });
      if (await forward("finalizado")) {
        await patchInfo(store, o.code, { waiting: null });
        await sql`update orders set delivered_at = coalesce(delivered_at, now()), delivery_proof = coalesce(delivery_proof, 'pedido iFood')
          where store_slug = ${store} and code = ${o.code} and courier_id is not null`;
      }
      return;
    case "CAN":
      if (now.status === "cancelado") return;
      await patchInfo(store, o.code, { waiting: null, notice: null, cancelReason: cancelReason(e.payload.metadata) });
      await setOrderStatus(store, o.code, "cancelado");
      return;
    case "CARF":
      await patchInfo(store, o.code, { waiting: null, notice: "O iFood recusou o cancelamento. O pedido segue valendo." });
      return;
    case "HSD":
      await patchInfo(store, o.code, { notice: (await openDispute(store, o.code, e.payload.metadata)) ? "O cliente abriu uma negociação pelo iFood. Responda no aviso no alto do quadro de Pedidos." : "O cliente abriu uma negociação pelo iFood. Responda no Portal do Parceiro." });
      return;
    case "HSS":
      await patchInfo(store, o.code, { notice: await settleDispute(e.payload.metadata) });
      return;
  }
}

/** Código do pedido no Fornum: IF-<número do iFood>. O número do iFood se repete com o tempo. */
async function insertOrder(store: string, externalId: string, m: ReturnType<typeof mapOrder>, km: number | null) {
  const sql = (await ready())!;
  for (let i = 1; i <= 50; i++) {
    const code = `IF-${m.info.displayId}${i > 1 ? `-${i}` : ""}`;
    try {
      await sql`
        insert into orders (store_slug, code, customer_id, customer_name, customer_phone, type, address, distance_km, delivery_fee_cents,
          items, total_cents, payment_method, payment_status, change_for_cents, status, promised_min, scheduled_for, origin, created_at,
          external_id, external_display_id, external)
        values (${store}, ${code}, ${null}, ${m.customerName}, ${m.customerPhone}, ${m.type}, ${m.address}, ${km}, ${m.deliveryFeeCents},
          ${sql.json(m.lines as never)}, ${m.totalCents}, ${m.method}, ${m.paymentStatus}, ${m.changeForCents}, 'analise', ${m.promisedMin},
          ${m.scheduledFor}, 'ifood', ${m.createdAt}, ${externalId}, ${m.info.displayId}, ${sql.json(m.info as never)})
        on conflict (origin, external_id) where external_id is not null do nothing`;
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  throw new Error("Não deu para gerar um código para o pedido do iFood.");
}

async function placed(e: EventRow, link: Link) {
  const sql = (await ready())!;
  const store = link.store_slug;
  const id = e.order_id!;
  if (!(await findOrder(id))) {
    const menu = await loadMenu(store);
    const drinks = resaleCategories((await getFlags(store)).finance ?? FINANCE_DEFAULT, menu.categories);
    const m = mapOrder(await fetchOrder(id), menu, drinks);
    let km: number | null = null;
    // entrega com motoboy da loja: a distância define o repasse dele
    if (m.info.deliveredBy === "MERCHANT" && m.coords && mapsOn()) {
      try {
        const origin = await storeOrigin(store);
        if (origin) km = await routeKm(origin, { ...m.coords, formatted: m.address ?? "" });
      } catch (err) {
        console.error("[ifood] distância", err);
      }
    }
    await insertOrder(store, id, m, km);
  }
  // eventos que chegaram antes do pedido existir
  const later = await sql<EventRow[]>`select id, code, order_id, merchant_id, payload from ifood_events where order_id = ${id} and code <> 'PLC' order by event_at, received_at`;
  for (const ev of later) {
    const o = await findOrder(id);
    if (o) await apply(ev, o);
  }
  const o = await findOrder(id);
  if (o && link.auto_accept && o.status === "analise" && !o.external.waiting) {
    try {
      await orderAction(id, "confirm");
      await markWaiting(o.store_slug, o.code, "confirm");
    } catch (err) {
      console.error("[ifood] aceite automático", err);
      await patchInfo(o.store_slug, o.code, { notice: "Não deu para aceitar automaticamente. Aceite pelo botão." });
    }
  }
}

async function handle(e: EventRow) {
  const sql = (await ready())!;
  const [link] = await sql<Link[]>`select store_slug, auto_accept from ifood_stores where merchant_id = ${e.merchant_id}`;
  const existing = e.order_id ? await findOrder(e.order_id) : null;
  if (e.code === "PLC") {
    // loja desvinculada: só registra
    if (link && e.order_id) await placed(e, link);
    return;
  }
  if (existing) await apply(e, existing);
}

/** Processa o que está pendente, na ordem em que aconteceu. Cada evento é reservado antes (dois servidores não fazem em dobro). */
export async function processPending(limit = 50) {
  const sql = await ready();
  if (!sql) return;
  const rows = await sql<{ id: string }[]>`
    select id from ifood_events
    where processed_at is null and attempts < ${MAX_ATTEMPTS} and (claimed_until is null or claimed_until < now())
    order by event_at, (code <> 'PLC'), received_at limit ${limit}`;
  for (const { id } of rows) {
    const [e] = await sql<EventRow[]>`
      update ifood_events set claimed_until = now() + interval '1 minute'
      where id = ${id} and processed_at is null and (claimed_until is null or claimed_until < now())
      returning id, code, order_id, merchant_id, payload`;
    if (!e) continue;
    try {
      await handle(e);
      await sql`update ifood_events set processed_at = now(), claimed_until = null, error = null where id = ${id}`;
    } catch (err) {
      console.error("[ifood] evento", e.code, err);
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      await sql`update ifood_events set attempts = attempts + 1, claimed_until = null, error = ${msg} where id = ${id}`;
    }
  }
}

export const pollMinMs = (fallback: number) => {
  const v = Number(process.env.IFOOD_POLL_MIN_MS);
  return process.env.IFOOD_POLL_MIN_MS && Number.isFinite(v) ? v : fallback;
};

let lastCleanup = 0;

/** Busca os eventos das lojas vinculadas, grava, processa e confirma o recebimento. */
export async function runPolling(): Promise<{ skipped?: string; received?: number; acked?: number }> {
  if (!ifoodOn()) return { skipped: "sem credenciais" };
  const sql = await ready();
  if (!sql) return { skipped: "sem banco" };
  const merchants = (await sql<{ merchant_id: string }[]>`select merchant_id from ifood_stores`).map((r) => r.merchant_id);
  if (!merchants.length) return { skipped: "nenhuma loja vinculada" };
  // o iFood recusa polling em intervalo curto (429): vale para todos os servidores juntos
  const turn = await sql`
    insert into ifood_state (key, at) values ('poll', now())
    on conflict (key) do update set at = now() where ifood_state.at <= now() - make_interval(secs => ${pollMinMs(25_000) / 1000})
    returning 1`;
  if (!turn.length) return { skipped: "consultado há pouco" };
  // o pronto automático roda depois dos eventos (cancelamento chega antes) e mesmo se a busca deles falhar
  try {
    return await syncEvents(sql, merchants);
  } finally {
    await autoReady().catch((e) => console.error("[ifood] pronto automático", e));
  }
}

async function syncEvents(sql: NonNullable<Awaited<ReturnType<typeof ready>>>, merchants: string[]) {
  const ids = await recordEvents(await pollEvents(merchants));
  await processPending();
  let acked = 0;
  if (ids.length) {
    // quem falhou fica sem ACK e volta no próximo polling; os ignorados também recebem ACK
    const open = new Set((await sql<{ id: string }[]>`
      select id from ifood_events where id in ${sql(ids)} and processed_at is null and attempts < ${MAX_ATTEMPTS}`).map((r) => r.id));
    const ack = [...new Set(ids.filter((id) => !open.has(id)))];
    if (ack.length) await acknowledge(ack);
    acked = ack.length;
  }
  if (Date.now() - lastCleanup > 3_600_000) {
    lastCleanup = Date.now();
    await sql`delete from ifood_events where received_at < now() - interval '90 days'`.catch(() => undefined);
  }
  return { received: ids.length, acked };
}

let lastBoardPoll = 0;
/** Reserva para quando o pg_cron não está ligado: o quadro ou a cozinha abertos puxam os eventos (30 s). */
export function ifoodOnBoardPoll() {
  if (!ifoodOn() || Date.now() - lastBoardPoll < pollMinMs(30_000)) return;
  lastBoardPoll = Date.now();
  try {
    after(() => runPolling().then(() => undefined, (e) => console.error("[ifood] polling", e)));
  } catch {
    /* fora de uma requisição: deixa para o próximo ciclo */
  }
}

/** Polling pelo Supabase: pg_cron chama o Fornum a cada 30 s enquanto houver loja vinculada. */
let jobOk = false;
export async function ensureIfoodJob(): Promise<{ on: boolean; why?: string }> {
  if (jobOk) return { on: true };
  if (!ifoodOn()) return { on: false, why: "sem as credenciais do app" };
  const sql = await ready();
  if (!sql) return { on: false, why: "sem banco" };
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (process.env.FORNUM_DOMAIN ? `www.${process.env.FORNUM_DOMAIN}` : null);
  if (process.env.VERCEL_ENV !== "production" || !host) return { on: false, why: "só no endereço de produção" };
  const [linked] = await sql`select 1 from ifood_stores limit 1`;
  if (!linked) return { on: false, why: "nenhuma loja vinculada" };
  if ((await secretsPlace()) !== "vault") return { on: false, why: "o Vault do Supabase não respondeu" };
  if (!(await systemSecret("cron_ifood"))) return { on: false, why: "não deu para guardar a chave interna" };
  try {
    await sql`create extension if not exists pg_net`;
    await sql`create extension if not exists pg_cron`;
    const url = `https://${host}/api/ifood/polling`;
    const job = `select net.http_post(
        url := '${url.replace(/'/g, "")}',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fornum:_sistema:cron_ifood')),
        body := '{}'::jsonb)
      where exists (select 1 from public.ifood_stores)`;
    await sql`select cron.schedule('fornum-ifood', '30 seconds', ${job})`;
    jobOk = true;
    return { on: true };
  } catch (e) {
    return { on: false, why: e instanceof Error ? e.message.slice(0, 160) : "erro ao ligar" };
  }
}

/** Confere a chave que o pg_cron manda. */
export async function ifoodCronAllowed(auth: string | null): Promise<boolean> {
  if (!auth?.startsWith("Bearer ")) return false;
  const secret = await systemSecret("cron_ifood");
  if (!secret) return false;
  const a = Buffer.from(auth.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
