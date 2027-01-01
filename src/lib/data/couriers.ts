// Motoboys da loja e as entregas deles. Só no servidor.
// O link pessoal (token) é a credencial do motoboy: trocar o link derruba o anterior na hora.

import { settleOrderLoyalty } from "./loyalty";
import { isDrinkName } from "@/lib/order-format";
import { randomBytes } from "node:crypto";
import { ready } from "@/lib/db";
import { quote } from "@/lib/delivery";
import { verifyDeliveryCode } from "@/lib/ifood/client";
import { odCourierFinish } from "@/lib/delivery-apps/actions";
import { isMarketOrigin } from "@/lib/delivery-apps/apps";
import type { Courier, DeliverySettings, DistanceBand, IfoodInfo, Order, OrderStatus } from "@/lib/types";
import { getFlags } from "./flags";
import * as mock from "./mock";

const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
function newToken(name: string) {
  const slug = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "motoboy";
  const rand = Array.from(randomBytes(10), (b) => ALPHA[b % ALPHA.length]).join("");
  return `${slug}-${rand}`;
}

export type StoreCourier = Courier & { example?: boolean };

type Row = { id: string; name: string; phone: string; token: string };
const toCourier = (r: Row): StoreCourier => ({ id: `m${r.id}`, name: r.name, phone: r.phone, token: r.token });

const g = globalThis as typeof globalThis & { __fornumCouriers?: (StoreCourier & { storeSlug: string; removed?: boolean })[] };
const mem = (g.__fornumCouriers ??= []);

/** Motoboys ativos. Com os exemplos ligados, os de exemplo vêm junto (marcados). */
export async function listCouriers(storeSlug: string): Promise<StoreCourier[]> {
  const sql = await ready();
  const real = sql
    ? (await sql<Row[]>`select id::text as id, name, phone, token from couriers where store_slug = ${storeSlug} and removed_at is null order by name`).map(toCourier)
    : mem.filter((c) => c.storeSlug === storeSlug && !c.removed).map(({ storeSlug: _s, removed: _r, ...c }) => c);
  const { demo } = await getFlags(storeSlug);
  return demo ? [...real, ...mock.couriers.map((c) => ({ ...c, example: true }))] : real;
}

export async function addCourier(storeSlug: string, name: string, phone: string, by: string): Promise<StoreCourier> {
  const token = newToken(name);
  const sql = await ready();
  if (!sql) {
    const c = { id: `m${Date.now()}`, name, phone, token };
    mem.push({ ...c, storeSlug });
    return c;
  }
  const [r] = await sql<Row[]>`insert into couriers (store_slug, name, phone, token, created_by) values (${storeSlug}, ${name}, ${phone}, ${token}, ${by})
    returning id::text as id, name, phone, token`;
  return toCourier(r);
}

const dbId = (id: string) => (/^m\d{1,18}$/.test(id) ? id.slice(1) : null);

export async function rotateToken(storeSlug: string, id: string): Promise<StoreCourier | null> {
  const sql = await ready();
  if (!sql) {
    const c = mem.find((x) => x.storeSlug === storeSlug && x.id === id && !x.removed);
    if (!c) return null;
    c.token = newToken(c.name);
    return c;
  }
  const n = dbId(id);
  if (!n) return null;
  const [c] = await sql<Row[]>`select id::text as id, name, phone, token from couriers where store_slug = ${storeSlug} and id = ${n}::bigint and removed_at is null`;
  if (!c) return null;
  const [r] = await sql<Row[]>`update couriers set token = ${newToken(c.name)} where id = ${n}::bigint returning id::text as id, name, phone, token`;
  return toCourier(r);
}

/** Tira da equipe (o histórico de entregas continua). O link para de abrir na hora. */
export async function removeCourier(storeSlug: string, id: string, by: string): Promise<string | null> {
  const sql = await ready();
  if (!sql) {
    const c = mem.find((x) => x.storeSlug === storeSlug && x.id === id);
    if (c) c.removed = true;
    return null;
  }
  const n = dbId(id);
  if (!n) return "Motoboy não encontrado.";
  const [busy] = await sql`select 1 from orders where store_slug = ${storeSlug} and courier_id = ${id} and status = 'entrega' limit 1`;
  if (busy) return "Ele está com entrega em rota. Finalize ou troque o motoboy dos pedidos antes de remover.";
  await sql`update couriers set removed_at = now(), removed_by = ${by} where store_slug = ${storeSlug} and id = ${n}::bigint and removed_at is null`;
  return null;
}

export async function courierByToken(token: string): Promise<(StoreCourier & { storeSlug: string }) | null> {
  if (!/^[a-z0-9-]{4,60}$/.test(token)) return null;
  const example = mock.couriers.find((c) => c.token === token);
  if (example) return { ...example, example: true, storeSlug: mock.store.slug };
  const sql = await ready();
  if (!sql) {
    const c = mem.find((x) => x.token === token && !x.removed);
    return c ? { id: c.id, name: c.name, phone: c.phone, token: c.token, storeSlug: c.storeSlug } : null;
  }
  const [r] = await sql<(Row & { store_slug: string })[]>`select id::text as id, name, phone, token, store_slug from couriers where token = ${token} and removed_at is null`;
  return r ? { ...toCourier(r), storeSlug: r.store_slug } : null;
}

// ---------- entregas do motoboy ----------

type ORow = {
  id: string; code: string; customer_id: string; customer_name: string; customer_phone: string; address: string | null; distance_km: string | null;
  items: { name: string; detail?: string; qty: number; unitCents: number; drink?: boolean }[]; total_cents: number; payment_method: Order["payment"]["method"]; origin: string | null; external: IfoodInfo | null;
  payment_status: "aprovado" | "na_entrega"; change_for_cents: number | null; status: OrderStatus; courier_payout_cents: number | null;
  delivery_fee_cents: number; promised_min: number; delivered_at: Date | null; delivery_proof: string | null;
};

const toOrder = (r: ORow, delivery: { bands: DistanceBand[]; settings: DeliverySettings }): Order => {
  const km = r.distance_km === null ? null : Number(r.distance_km);
  const band = km !== null ? quote(delivery.bands, delivery.settings, km) : null;
  return {
    id: `db_${r.id}`, code: r.code, channel: isMarketOrigin(r.origin) ? r.origin : "proprio",
    ...(isMarketOrigin(r.origin) && r.external ? { ifood: r.external, origin: r.origin, customerPhone: r.customer_phone } : {}), status: r.status, type: "delivery", customerId: `db_${r.customer_id}`, customerName: r.customer_name,
    address: r.address, distanceKm: km, deliveryFeeCents: r.delivery_fee_cents,
    courierPayoutCents: r.courier_payout_cents ?? (band && band.ok ? band.payoutCents : 0), courierId: null, totalCents: r.total_cents,
    items: r.items.map((l) => ({ qty: l.qty, name: l.detail ? `${l.name} (${l.detail})` : l.name, unitCents: l.unitCents, drink: l.drink ?? isDrinkName(l.name) })),
    payment: { method: r.payment_method, channel: r.payment_status === "aprovado" ? "online" : "na_entrega", status: r.payment_status, changeForCents: r.change_for_cents ?? undefined },
    createdAt: 0, promisedMin: r.promised_min,
  };
};

/** Em rota agora e entregues nas últimas 18 horas. */
export async function courierOrders(storeSlug: string, courierId: string) {
  const sql = await ready();
  if (!sql) return { open: [] as Order[], done: [] as { order: Order; proof: string }[] };
  const rows = await sql<ORow[]>`
    select * from orders where store_slug = ${storeSlug} and courier_id = ${courierId}
      and (status = 'entrega' or (status = 'finalizado' and delivered_at > now() - interval '18 hours'))
    order by coalesce(delivered_at, dispatched_at) desc`;
  const { delivery } = await getFlags(storeSlug);
  return {
    open: rows.filter((r) => r.status === "entrega").map((r) => toOrder(r, delivery)),
    done: rows.filter((r) => r.status === "finalizado").map((r) => ({ order: toOrder(r, delivery), proof: r.delivery_proof ?? "código" })),
  };
}

/** Código do cliente: os 4 últimos números do celular dele. Conferido aqui, nunca no celular do motoboy. */
export async function finishDelivery(storeSlug: string, courierId: string, code: string, how: { code?: string; reason?: string }): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "Sem banco.";
  const [o] = await sql<{ customer_phone: string; origin: string; external_id: string | null }[]>`
    select customer_phone, origin, external_id from orders where store_slug = ${storeSlug} and code = ${code} and courier_id = ${courierId} and status = 'entrega'`;
  if (!o) return "Esse pedido não está mais com você. Atualize a página.";
  let proof: string;
  if (o.origin === "99food") {
    // o código de entrega da 99Food é conferido na própria 99Food
    const r = await odCourierFinish("99food", storeSlug, code, how);
    if ("erro" in r) return r.erro;
    proof = r.proof;
  } else if (o.origin === "ifood" && how.code !== undefined) {
    // no iFood o telefone é um 0800: o código é o do app do cliente, conferido no próprio iFood
    if (!/^\d{4,8}$/.test(how.code)) return "Digite o código de entrega que o cliente mostrar.";
    try {
      if (!(await verifyDeliveryCode(o.external_id ?? "", how.code))) return "O iFood não aceitou esse código. Peça ao cliente o código que aparece no app do iFood.";
    } catch (e) {
      console.error("[ifood] código de entrega", code, e);
      return "Não deu para conferir no iFood. Tente de novo ou finalize sem o código.";
    }
    proof = "código iFood";
  } else if (how.code !== undefined) {
    if (!/^\d{4}$/.test(how.code)) return "O código tem 4 números.";
    if (o.customer_phone.replace(/\D/g, "").slice(-4) !== how.code) return "Código não confere. Peça de novo ao cliente.";
    proof = "código";
  } else {
    const reason = (how.reason ?? "").trim().slice(0, 120);
    if (!reason) return "Diga por que vai finalizar sem o código.";
    proof = `sem código: ${reason}`;
  }
  await sql`
    update orders set status = 'finalizado', delivered_at = now(), delivery_proof = ${proof}, updated_at = now(),
      status_log = status_log || jsonb_build_array(jsonb_build_object('status', 'finalizado', 'at', now()))
    where store_slug = ${storeSlug} and code = ${code} and courier_id = ${courierId} and status = 'entrega'`;
  await settleOrderLoyalty(storeSlug, code, "motoboy (entrega confirmada)");
  return null;
}

/** Entregas finalizadas e ainda sem acerto, por motoboy. */
export async function shiftTotals(storeSlug: string) {
  const sql = await ready();
  if (!sql) return [];
  return sql<{ courier_id: string; deliveries: { orderCode: string; payoutCents: number }[]; cash_cents: number }[]>`
    select courier_id,
      json_agg(json_build_object('orderCode', code, 'payoutCents', coalesce(courier_payout_cents, 0)) order by delivered_at) as deliveries,
      coalesce(sum(coalesce((external->'payment'->>'pendingCents')::int, total_cents)) filter (where payment_method = 'dinheiro' and payment_status = 'na_entrega'), 0)::int as cash_cents
    from orders
    where store_slug = ${storeSlug} and courier_id is not null and status = 'finalizado' and settlement_id is null
      and delivered_at > now() - interval '3 days'
    group by courier_id`;
}

/** Dinheiro de entregas que ainda está com os motoboys (sem acerto). */
export async function cashWithCouriers(storeSlug: string): Promise<number> {
  const sql = await ready();
  if (!sql) return 0;
  const [r] = await sql<{ c: number }[]>`
    select coalesce(sum(coalesce((external->'payment'->>'pendingCents')::int, total_cents)), 0)::int as c from orders
    where store_slug = ${storeSlug} and courier_id is not null and status = 'finalizado' and settlement_id is null
      and payment_method = 'dinheiro' and payment_status = 'na_entrega' and delivered_at > now() - interval '3 days'`;
  return r.c;
}

export interface Settlement {
  id: string;
  courierName: string;
  orderCodes: string[];
  dueCents: number;
  cashCents: number;
  settledBy: string;
  settledAt: string;
}

export async function listSettlements(storeSlug: string): Promise<Settlement[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ id: string; courier_name: string; order_codes: string[]; due_cents: number; cash_cents: number; settled_by: string; settled_at: Date }[]>`
    select id::text as id, courier_name, order_codes, due_cents, cash_cents, settled_by, settled_at from courier_settlements
    where store_slug = ${storeSlug} and settled_at > now() - interval '18 hours' order by settled_at desc`;
  return rows.map((r) => ({ id: r.id, courierName: r.courier_name, orderCodes: r.order_codes, dueCents: r.due_cents, cashCents: r.cash_cents, settledBy: r.settled_by, settledAt: r.settled_at.toISOString() }));
}
