// Pedidos e clientes gravados no banco. Só no servidor.
// As telas e rotas passam por aqui; nenhuma fala com o banco direto.

import type { PendingQuery, Row } from "postgres";
import { isDrinkName } from "@/lib/order-format";
import { queuePurchase } from "./conversions";
import { queueOrderNotice } from "@/lib/whatsapp/outbox";
import { ready } from "@/lib/db";
import { quote } from "@/lib/delivery";
import { priceLine, type MenuDoc, type MenuPick } from "@/lib/menu-price";
import { getFlags } from "./flags";
import type { Customer, CustomerSignup, DeliverySettings, DistanceBand, IfoodInfo, Order, OrderStatus, PaymentMethod } from "@/lib/types";
import { autoReadyAt, liveIfood, stuckOnDelivery } from "@/lib/ifood/info";
import * as mock from "./mock";

/** O pedido como a tela do cliente manda. O servidor refaz a taxa e o total. */
export interface OrderDraft {
  code: string;
  type: "delivery" | "retirada";
  address: string | null;
  distanceKm: number | null;
  etaMin: number;
  lines: { name: string; detail?: string; qty: number; unitCents: number; pick?: MenuPick }[];
  changeForCents?: number | null;
  /** loja fechada: "abertura" ou o início do intervalo agendado (ms) */
  when?: "agora" | "abertura" | number;
  /** origem do cliente (UTM, anúncio ou site que mandou) */
  utm?: OrderUtm | null;
  /** cookies e cliques de anúncio, IP e navegador: vão para a API de Conversões do Meta e a Events API do TikTok */
  ads?: OrderAds | null;
}

export interface OrderAds { fbp?: string; fbc?: string; ttp?: string; ttclid?: string; url?: string; ip?: string; ua?: string; consent?: boolean }

export function cleanAds(raw: unknown): OrderAds | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a !== "object") return null;
  const s = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const consent = a.consent === true;
  // sem o aceite dos cookies, nada de identificador de anúncio vai junto com o pedido
  const out: OrderAds = consent ? { fbp: s(a.fbp), fbc: s(a.fbc), ttp: s(a.ttp), ttclid: s(a.ttclid), url: s(a.url), consent } : { url: s(a.url), consent };
  if (out.url && !/^https?:\/\//.test(out.url)) delete out.url;
  return out;
}

export interface OrderUtm { source: string; medium: string; campaign?: string; content?: string; term?: string; click?: string }

/** Limpa a origem que veio do celular: só texto curto, sem nada além dos campos conhecidos. */
export function cleanUtm(raw: unknown): OrderUtm | null {
  const u = raw as Record<string, unknown> | null;
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : undefined);
  if (!u || typeof u !== "object" || !s(u.source)) return null;
  const click = ["gclid", "fbclid", "ttclid"].includes(u.click as string) ? (u.click as string) : undefined;
  return { source: s(u.source)!.toLowerCase(), medium: (s(u.medium) ?? "(nao_informado)").toLowerCase(), campaign: s(u.campaign), content: s(u.content), term: s(u.term), click };
}

export interface CheckedOrder extends OrderDraft {
  /** preenchido pelo servidor depois de conferir o horário; null = agora */
  scheduledFor?: Date | null;
  subtotalCents: number;
  feeCents: number;
  totalCents: number;
}

/** Confere o rascunho: itens válidos, entrega dentro do raio, taxa pela tabela da loja. */
export function checkDraft(raw: unknown, menu: Omit<MenuDoc, "categories">, delivery: { bands: DistanceBand[]; settings: DeliverySettings }): CheckedOrder | string {
  const d = raw as Partial<OrderDraft> | null;
  if (!d || typeof d.code !== "string" || !/^[A-Za-z0-9-]{1,20}$/.test(d.code)) return "Código de pedido inválido.";
  if (d.type !== "delivery" && d.type !== "retirada") return "Escolha entrega ou retirada.";
  if (!Array.isArray(d.lines) || d.lines.length === 0) return "A sacola está vazia.";
  if (d.lines.length > 40) return "Sacola grande demais.";
  // o preço de cada item sai do cardápio salvo, não da tela
  const lines: CheckedOrder["lines"] = [];
  for (const l of d.lines) {
    if (!l || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 50 || !l.pick || typeof l.pick !== "object") return "Há itens inválidos na sacola. Monte de novo.";
    const p = priceLine(menu, l.pick);
    if (typeof p === "string") return p;
    if (p.unitCents !== l.unitCents) return `O preço de ${p.name} mudou para ${(p.unitCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Tire o item da sacola e adicione de novo.`;
    lines.push({ name: p.name, detail: p.detail, qty: l.qty, unitCents: p.unitCents });
  }
  const subtotalCents = lines.reduce((t, l) => t + l.qty * l.unitCents, 0);
  if (d.type === "delivery" && subtotalCents < delivery.settings.minOrderCents) return "O pedido não chega ao mínimo para entrega.";
  let feeCents = 0;
  if (d.type === "delivery") {
    if (typeof d.address !== "string" || !d.address.trim() || typeof d.distanceKm !== "number") return "Informe o endereço de entrega.";
    const q = quote(delivery.bands, delivery.settings, d.distanceKm, subtotalCents);
    if (!q.ok) return "Endereço fora da área de entrega.";
    feeCents = q.feeCents;
  }
  return {
    code: d.code,
    type: d.type,
    address: d.type === "delivery" ? d.address!.trim().slice(0, 200) : null,
    distanceKm: d.type === "delivery" ? d.distanceKm! : null,
    etaMin: Number.isInteger(d.etaMin) ? d.etaMin! : 40,
    lines,
    changeForCents: typeof d.changeForCents === "number" ? d.changeForCents : null,
    utm: cleanUtm(d.utm),
    ads: cleanAds(d.ads),
    subtotalCents,
    feeCents,
    totalCents: subtotalCents + feeCents,
  };
}

// ---------- clientes ----------

// Sem banco (rodando local sem POSTGRES_URL), os cadastros ficam na memória.
const g = globalThis as typeof globalThis & { __fornumSignups?: Map<string, Customer> };
const memory = (g.__fornumSignups ??= new Map<string, Customer>());

const digits = (s: string) => s.replace(/\D/g, "");
export const fmtPhone = (d: string) => (d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`);

/** Grava ou atualiza o cliente pela chave WhatsApp e devolve o id. */
export async function saveCustomer(storeSlug: string, s: CustomerSignup, optInText: string): Promise<string> {
  const sql = await ready();
  const phone = digits(s.phone);
  if (sql) {
    const [row] = await sql<{ id: string }[]>`
      insert into customers (store_slug, phone, first_name, last_name, email, marketing_opt_in, opt_in_at, opt_in_text)
      values (${storeSlug}, ${phone}, ${s.firstName}, ${s.lastName}, ${s.email}, ${s.marketingOptIn},
              ${s.marketingOptIn ? sql`now()` : null}, ${s.marketingOptIn ? optInText : null})
      on conflict (store_slug, phone) do update set
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        email = excluded.email,
        opt_in_at = case when excluded.marketing_opt_in and not customers.marketing_opt_in then now()
                         when excluded.marketing_opt_in then customers.opt_in_at else null end,
        opt_in_text = case when excluded.marketing_opt_in and not customers.marketing_opt_in then excluded.opt_in_text
                           when excluded.marketing_opt_in then customers.opt_in_text else null end,
        marketing_opt_in = excluded.marketing_opt_in,
        updated_at = now()
      returning id`;
    return row.id;
  }
  const prev = memory.get(phone);
  const changed = !prev || prev.marketingOptIn !== s.marketingOptIn;
  const c: Customer = {
    id: prev?.id ?? `c_${phone}`,
    name: `${s.firstName} ${s.lastName}`,
    phone: fmtPhone(phone),
    email: s.email,
    orders: prev?.orders ?? 0,
    lastOrder: prev?.lastOrder ?? null,
    avgTicketCents: prev?.avgTicketCents ?? 0,
    totalCents: prev?.totalCents ?? 0,
    segment: prev?.segment ?? "novo_contato",
    addresses: prev?.addresses ?? [],
    registered: true,
    source: "cardapio",
    marketingOptIn: s.marketingOptIn,
    optInAt: s.marketingOptIn ? (changed ? new Date().toISOString() : prev?.optInAt) : undefined,
    optInText: s.marketingOptIn ? (changed ? optInText : prev?.optInText) : undefined,
  };
  memory.set(phone, c);
  return c.id;
}

/** Clientes cadastrados no cardápio, com as contas dos pedidos feitos pelo Fornum. */
export async function listSignups(storeSlug: string): Promise<Customer[]> {
  const sql = await ready();
  if (!sql) return [...memory.values()].reverse();
  const rows = await sql<{
    id: string; phone: string; first_name: string; last_name: string; email: string; source: string;
    marketing_opt_in: boolean; opt_in_at: Date | null; opt_in_text: string | null;
    n: number; total: number; last: Date | null;
  }[]>`
    select c.*, count(o.id)::int as n, coalesce(sum(o.total_cents), 0)::int as total, max(o.created_at) as last
    from customers c
    left join orders o on o.customer_id = c.id and o.payment_status in ('aprovado', 'na_entrega') and o.status <> 'cancelado'
    where c.store_slug = ${storeSlug}
    group by c.id
    order by c.updated_at desc`;
  return rows.map((r) => ({
    id: r.id,
    name: `${r.first_name} ${r.last_name}`,
    phone: fmtPhone(r.phone),
    email: r.email,
    orders: r.n,
    lastOrder: r.last ? r.last.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : null,
    avgTicketCents: r.n ? Math.round(r.total / r.n) : 0,
    totalCents: r.total,
    segment: r.n === 0 ? "novo_contato" : r.n === 1 ? "primeiro" : "recorrente",
    addresses: [],
    registered: true,
    source: r.source as Customer["source"],
    marketingOptIn: r.marketing_opt_in,
    optInAt: r.opt_in_at?.toISOString(),
    optInText: r.opt_in_text ?? undefined,
  }));
}

// ---------- pedidos ----------

export interface SaveOrder {
  storeSlug: string;
  order: CheckedOrder;
  customerId: string;
  customerName: string;
  customerPhone: string;
  method: PaymentMethod;
  paymentStatus: "aguardando" | "aprovado" | "na_entrega";
  mpOrderId?: string;
  /** de onde veio: cardápio do cliente, telefone ou balcão (lançado pela loja) */
  origin?: "cardapio" | "telefone" | "balcao";
  /** quem lançou, quando foi a loja */
  createdBy?: string | null;
}

/** Grava o pedido. Um novo Pix para o mesmo pedido só troca o pagamento. Devolve false sem banco. */
export async function saveOrder(o: SaveOrder): Promise<boolean> {
  const sql = await ready();
  if (!sql) return false;
  const d = o.order;
  await sql`
    insert into orders (store_slug, code, customer_id, customer_name, customer_phone, type, address, distance_km,
      delivery_fee_cents, items, total_cents, payment_method, payment_status, change_for_cents, mp_order_id, promised_min, scheduled_for, origin, utm, ads)
    values (${o.storeSlug}, ${d.code}, ${o.customerId}, ${o.customerName}, ${digits(o.customerPhone)}, ${d.type}, ${d.address},
      ${d.distanceKm}, ${d.feeCents}, ${sql.json(d.lines)}, ${d.totalCents}, ${o.method}, ${o.paymentStatus},
      ${d.changeForCents ?? null}, ${o.mpOrderId ?? null}, ${d.etaMin}, ${d.scheduledFor ?? null}, ${o.origin ?? "cardapio"}, ${d.utm ? sql.json(d.utm as never) : null}, ${d.ads ? sql.json(d.ads as never) : null})
    on conflict (store_slug, code) do update set
      scheduled_for = excluded.scheduled_for,
      payment_method = excluded.payment_method,
      payment_status = excluded.payment_status,
      mp_order_id = excluded.mp_order_id,
      updated_at = now()
    where orders.payment_status <> 'aprovado' and orders.origin <> 'ifood'`;
  // compra confirmada vai para a API de Conversões do Meta e a Events API do TikTok
  if ((o.origin ?? "cardapio") === "cardapio" && (o.paymentStatus === "aprovado" || o.paymentStatus === "na_entrega")) await queuePurchase(o.storeSlug, d.code);
  return true;
}

/** Pagamento aprovado pelo Mercado Pago: o pedido entra no kanban. */
export async function markPaid(storeSlug: string, code: string, mpOrderId: string) {
  const sql = await ready();
  if (!sql) return;
  await sql`
    update orders set payment_status = 'aprovado', updated_at = now(),
      status_log = status_log || jsonb_build_array(jsonb_build_object('status', 'pago', 'at', now()))
    where store_slug = ${storeSlug} and code = ${code} and mp_order_id = ${mpOrderId} and payment_status = 'aguardando'`;
  await queuePurchase(storeSlug, code);
}

/** Troca condicional: só muda se o pedido ainda está em `from` (e passa na `guard`). Devolve false se outro chegou antes. */
export interface OnlyIf { from: OrderStatus; by?: string; patch?: object; guard?: PendingQuery<Row[]> }

export async function setOrderStatus(storeSlug: string, code: string, status: OrderStatus, courierId?: string | null, only?: OnlyIf) {
  const sql = await ready();
  if (!sql) return false;
  // saindo para entrega, grava o motoboy e o repasse pela faixa de km; voltando, solta o motoboy
  const going = status === "entrega" && courierId ? courierId : null;
  const r = await sql`
    update orders set status = ${status}, updated_at = now(),
      status_log = status_log || jsonb_build_array(jsonb_build_object('status', ${status}::text, 'at', now())${only?.by ? sql` || jsonb_build_object('by', ${only.by}::text)` : sql``}),
      ${only?.patch ? sql`external = external || ${sql.json(only.patch as never)},` : sql``}
      courier_id = case when ${status}::text = 'entrega' then ${going} when ${status}::text in ('analise', 'preparo', 'pronto', 'cancelado') then null else courier_id end,
      dispatched_at = case when ${status}::text = 'entrega' then now() else dispatched_at end
    where store_slug = ${storeSlug} and code = ${code} and (status <> ${status} or coalesce(courier_id, '') <> coalesce(${going}, courier_id, ''))
      ${only ? sql`and status = ${only.from}` : sql``} ${only?.guard ?? sql``}`;
  if (r.count === 0) {
    if (only) return false;
    const [same] = await sql`select 1 from orders where store_slug = ${storeSlug} and code = ${code}`;
    return !!same;
  }
  if (going) {
    const [o] = await sql<{ distance_km: string | null }[]>`select distance_km from orders where store_slug = ${storeSlug} and code = ${code}`;
    const { delivery } = await getFlags(storeSlug);
    const q = o?.distance_km != null ? quote(delivery.bands, delivery.settings, Number(o.distance_km)) : null;
    await sql`update orders set courier_payout_cents = ${q && q.ok ? q.payoutCents : 0} where store_slug = ${storeSlug} and code = ${code}`;
  }
  // aviso no WhatsApp (só cardápio e telefone; a fila confere o resto)
  await queueOrderNotice(storeSlug, code, status);
  return true;
}

const fmt0800 = (d: string) => (/^0800\d{7}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : d);

/** Pedidos do cardápio que a loja precisa ver agora: pagos ou para pagar na entrega, ainda abertos. */
export type LiveOrder = Order & { customerPhone: string; createdAtIso: string; scheduledForIso: string | null };

export async function listLiveOrders(storeSlug: string): Promise<LiveOrder[] | null> {
  const sql = await ready();
  if (!sql) return null;
  const rows = await sql<{
    id: string; code: string; customer_id: string; customer_name: string; customer_phone: string; type: "delivery" | "retirada";
    address: string | null; distance_km: string | null; delivery_fee_cents: number; items: CheckedOrder["lines"]; total_cents: number;
    payment_method: Order["payment"]["method"]; payment_status: "aprovado" | "na_entrega"; change_for_cents: number | null; status: OrderStatus;
    promised_min: number; created_at: Date; scheduled_for: Date | null; courier_id: string | null; origin: "cardapio" | "telefone" | "balcao" | "ifood" | null;
    external: IfoodInfo | null; status_log: { status: string; at: string }[];
  }[]>`
    select * from orders
    where store_slug = ${storeSlug}
      and payment_status in ('aprovado', 'na_entrega')
      and status not in ('finalizado', 'cancelado')
      and (created_at > now() - interval '18 hours' or scheduled_for > now() - interval '6 hours')
    order by coalesce(scheduled_for, created_at)`;
  const { delivery } = await getFlags(storeSlug);
  const [link] = await sql<{ ready_min: number }[]>`select ready_min from ifood_stores where store_slug = ${storeSlug}`;
  return rows.map((r) => {
    const km = r.distance_km === null ? null : Number(r.distance_km);
    const band = km !== null ? quote(delivery.bands, delivery.settings, km) : null;
    let ifood = r.origin === "ifood" && r.external ? liveIfood(r.external) : undefined;
    if (ifood && link && r.status === "preparo") ifood = { ...ifood, autoReadyAt: autoReadyAt(r.status_log, r.scheduled_for, ifood, link.ready_min)?.toISOString() ?? null };
    if (ifood && stuckOnDelivery(r.status, r.status_log, ifood)) ifood = { ...ifood, canFinish: true };
    return {
      id: `db_${r.id}`,
      code: r.code,
      origin: r.origin ?? "cardapio",
      channel: ifood ? ("ifood" as const) : ("proprio" as const),
      ...(ifood ? { ifood } : {}),
      status: r.status,
      type: r.type,
      // pedido do iFood não tem cadastro: um id só dele, para não misturar com outros
      customerId: ifood ? `ifood_${r.id}` : `db_${r.customer_id}`,
      customerName: r.customer_name,
      customerPhone: ifood && r.customer_phone ? fmt0800(r.customer_phone) : r.customer_phone,
      address: r.address,
      items: (r.items as (CheckedOrder["lines"][number] & { note?: string; unlinked?: boolean; drink?: boolean })[]).map((l) => ({
        qty: l.qty,
        name: l.detail ? `${l.name} (${l.detail})` : l.name,
        unitCents: l.unitCents,
        drink: l.drink ?? isDrinkName(l.name),
        ...(l.note ? { note: l.note } : {}),
        ...(l.unlinked ? { unlinked: true } : {}),
      })),
      distanceKm: km,
      deliveryFeeCents: r.delivery_fee_cents,
      courierPayoutCents: band && band.ok ? band.payoutCents : 0,
      courierId: r.courier_id,
      totalCents: r.total_cents,
      payment: {
        method: r.payment_method,
        channel: r.payment_status === "aprovado" ? "online" : "na_entrega",
        status: r.payment_status,
        changeForCents: r.change_for_cents ?? undefined,
      },
      createdAt: 0,
      promisedMin: r.promised_min,
      createdAtIso: r.created_at.toISOString(),
      scheduledForIso: r.scheduled_for?.toISOString() ?? null,
      scheduledFor: r.scheduled_for?.toISOString() ?? null,
    } satisfies LiveOrder;
  });
}

// ---------- acompanhamento do cliente ----------

/** O que a tela do cliente pode ver do pedido: só andamento e horários, sem nome, telefone ou endereço. */
export interface Tracking {
  status: OrderStatus;
  type: "delivery" | "retirada";
  payment: "aguardando" | "aprovado" | "na_entrega" | "recusado";
  createdAt: string;
  steps: { status: string; at: string }[];
  scheduledFor: string | null;
}

export async function getTracking(storeSlug: string, code: string): Promise<Tracking | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{ status: OrderStatus; type: Tracking["type"]; payment_status: Tracking["payment"]; created_at: Date; status_log: Tracking["steps"]; scheduled_for: Date | null }[]>`
    select status, type, payment_status, created_at, status_log, scheduled_for from orders
    where store_slug = ${storeSlug} and code = ${code} and origin <> 'ifood' and created_at > now() - interval '2 days'`;
  if (!r) return null;
  return { status: r.status, type: r.type, payment: r.payment_status, createdAt: r.created_at.toISOString(), steps: r.status_log, scheduledFor: r.scheduled_for?.toISOString() ?? null };
}

// ---------- pedido lançado pela loja (telefone ou balcão) ----------

/** Cliente que ligou ou veio ao balcão: cria pelo telefone sem mexer no cadastro de quem já existe. */
export async function staffCustomer(storeSlug: string, firstName: string, lastName: string, phone: string): Promise<string> {
  const sql = await ready();
  const p = digits(phone);
  if (!sql) return `mem_${p}`;
  const [row] = await sql<{ id: string }[]>`
    insert into customers (store_slug, phone, first_name, last_name, email, source)
    values (${storeSlug}, ${p}, ${firstName}, ${lastName}, '', 'loja')
    on conflict (store_slug, phone) do update set updated_at = now()
    returning id`;
  return row.id;
}

/** Busca pelo telefone: nome e os últimos endereços usados. */
export async function findByPhone(storeSlug: string, phone: string) {
  const sql = await ready();
  const p = digits(phone);
  if (!sql || p.length < 10) return null;
  const [c] = await sql<{ first_name: string; last_name: string }[]>`select first_name, last_name from customers where store_slug = ${storeSlug} and phone = ${p}`;
  const addrs = await sql<{ address: string }[]>`
    select address from orders where store_slug = ${storeSlug} and customer_phone = ${p} and origin <> 'ifood' and address is not null
    group by address order by max(created_at) desc limit 3`;
  if (!c && addrs.length === 0) return null;
  return { name: c ? `${c.first_name} ${c.last_name}`.trim() : "", addresses: addrs.map((a) => a.address) };
}

/** Código curto e único para o pedido da loja (T de telefone, B de balcão). */
export async function newStaffCode(storeSlug: string, prefix: "T" | "B"): Promise<string> {
  const sql = await ready();
  for (let i = 0; i < 20; i++) {
    const code = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!sql) return code;
    const [hit] = await sql`select 1 from orders where store_slug = ${storeSlug} and code = ${code} and created_at > now() - interval '30 days'`;
    if (!hit) return code;
  }
  return `${prefix}-${Date.now() % 100000}`;
}

export interface SourceRow { source: string; medium: string; campaign: string | null; orders: number; totalCents: number }

/** De onde vieram os pedidos do cardápio nos últimos dias (pela origem gravada no pedido). */
export async function ordersBySource(storeSlug: string, days = 30): Promise<SourceRow[] | null> {
  const sql = await ready();
  if (!sql) return null;
  const rows = await sql<{ source: string | null; medium: string | null; campaign: string | null; n: number; total: string }[]>`
    select utm->>'source' as source, utm->>'medium' as medium, utm->>'campaign' as campaign, count(*)::int as n, sum(total_cents)::text as total
    from orders
    where store_slug = ${storeSlug} and origin = 'cardapio' and status <> 'cancelado' and payment_status in ('aprovado', 'na_entrega')
      and created_at > now() - make_interval(days => ${days})
    group by 1, 2, 3 order by sum(total_cents) desc limit 40`;
  return rows.map((r) => ({ source: r.source ?? "direto", medium: r.medium ?? "sem origem", campaign: r.campaign, orders: r.n, totalCents: Number(r.total) }));
}
