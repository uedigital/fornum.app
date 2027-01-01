// Pedidos e clientes gravados no banco. Só no servidor.
// As telas e rotas passam por aqui; nenhuma fala com o banco direto.

import type { PendingQuery, Row } from "postgres";
import { randomBytes } from "node:crypto";
import { isDrinkName } from "@/lib/order-format";
import { queuePurchase } from "./conversions";
import { queueOrderNotice } from "@/lib/whatsapp/outbox";
import { ready } from "@/lib/db";
import { quote } from "@/lib/delivery";
import { priceLine, type MenuDoc, type MenuPick, type PricedLine } from "@/lib/menu-price";
import { getFlags } from "./flags";
import { earnedByOrder, settleOrderLoyalty } from "./loyalty";
import type { Customer, CustomerSignup, DeliverySettings, DistanceBand, IfoodInfo, Order, OrderStatus, PaymentMethod } from "@/lib/types";
import { autoReadyAt, liveIfood, stuckOnDelivery } from "@/lib/ifood/info";
import { appOf, isMarketOrigin } from "@/lib/delivery-apps/apps";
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
  /** chave aleatória do link de acompanhamento, criada no aparelho junto com o pedido */
  token?: string;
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
  /** preenchido pelo servidor (applyLoyalty): quanto do saldo entrou como desconto */
  cashbackCents?: number;
  /** prêmio da roleta usado neste pedido */
  prizeCents?: number;
  prizeLabel?: string;
  prizeKind?: string;
}

/** Uma linha montada na tela, conferida no cardápio salvo: o preço não vem de fora. Devolve a mensagem quando não vale. */
export function checkLine(menu: Omit<MenuDoc, "categories">, l: { qty?: number; unitCents?: number; pick?: MenuPick } | null | undefined, where = "sacola"): PricedLine | string {
  if (!l || !Number.isInteger(l.qty) || l.qty! < 1 || l.qty! > 50 || !l.pick || typeof l.pick !== "object") return `Há itens inválidos na ${where}. Monte de novo.`;
  const p = priceLine(menu, l.pick);
  if (typeof p !== "string" && p.unitCents !== l.unitCents) return `O preço de ${p.name} mudou para ${(p.unitCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Tire o item da ${where} e adicione de novo.`;
  return p;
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
    const p = checkLine(menu, l);
    if (typeof p === "string") return p;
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
    token: typeof d.token === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(d.token) ? d.token : undefined,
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
    ext_source: string | null; ext_orders: number | null; ext_day: string | null; ext_segment: string | null; ext_products: string | null; tags: string[];
  }[]>`
    select c.*, to_char(c.ext_last_order, 'DD/MM/YYYY') as ext_day, count(o.id)::int as n, coalesce(sum(o.total_cents), 0)::int as total, max(o.created_at) as last
    from customers c
    left join orders o on o.customer_id = c.id and o.payment_status in ('aprovado', 'na_entrega') and o.status <> 'cancelado'
    where c.store_slug = ${storeSlug}
    group by c.id
    order by c.updated_at desc, c.ext_last_order desc nulls last`;
  return rows.map((r) => ({
    id: r.id,
    name: `${r.first_name} ${r.last_name}`.trim(),
    phone: fmtPhone(r.phone),
    email: r.email,
    orders: r.n,
    lastOrder: r.last ? r.last.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : null,
    avgTicketCents: r.n ? Math.round(r.total / r.n) : 0,
    totalCents: r.total,
    segment: r.n === 0 ? (r.ext_source || r.source === "planilha" ? "importado" : "novo_contato") : r.n === 1 ? "primeiro" : "recorrente",
    addresses: [],
    registered: true,
    source: r.source as Customer["source"],
    marketingOptIn: r.marketing_opt_in,
    optInAt: r.opt_in_at?.toISOString(),
    optInText: r.opt_in_text ?? undefined,
    tags: r.tags,
    before: r.ext_source ? { orders: r.ext_orders, lastOrder: r.ext_day, segment: r.ext_segment, products: r.ext_products } : undefined,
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
      delivery_fee_cents, items, total_cents, payment_method, payment_status, change_for_cents, mp_order_id, promised_min, scheduled_for, origin, utm, ads, access_token, cashback_cents, prize_cents, loyalty)
    values (${o.storeSlug}, ${d.code}, ${o.customerId}, ${o.customerName}, ${digits(o.customerPhone)}, ${d.type}, ${d.address},
      ${d.distanceKm}, ${d.feeCents}, ${sql.json(d.lines)}, ${d.totalCents}, ${o.method}, ${o.paymentStatus},
      ${d.changeForCents ?? null}, ${o.mpOrderId ?? null}, ${d.etaMin}, ${d.scheduledFor ?? null}, ${o.origin ?? "cardapio"}, ${d.utm ? sql.json(d.utm as never) : null}, ${d.ads ? sql.json(d.ads as never) : null}, ${d.token ?? randomBytes(16).toString("base64url")}, ${d.cashbackCents ?? 0}, ${d.prizeCents ?? 0}, ${d.prizeCents ? sql.json({ prizeLabel: d.prizeLabel, prizeKind: d.prizeKind }) : null})
    on conflict (store_slug, code) do update set
      scheduled_for = excluded.scheduled_for,
      items = excluded.items,
      delivery_fee_cents = excluded.delivery_fee_cents,
      total_cents = excluded.total_cents,
      cashback_cents = excluded.cashback_cents,
      prize_cents = excluded.prize_cents,
      loyalty = excluded.loyalty,
      payment_method = excluded.payment_method,
      payment_status = excluded.payment_status,
      mp_order_id = excluded.mp_order_id,
      change_for_cents = excluded.change_for_cents,
      updated_at = now()
    where orders.payment_status <> 'aprovado' and orders.origin not in ('ifood', '99food') and orders.access_token = excluded.access_token`;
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

export async function setOrderStatus(storeSlug: string, code: string, status: OrderStatus, courierId?: string | null, only?: OnlyIf, actor?: string | null) {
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
      and not (tab_id is not null and status = 'cancelado')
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
  } else if (status === "entrega") {
    // saiu sem motoboy: não há repasse
    await sql`update orders set courier_payout_cents = null where store_slug = ${storeSlug} and code = ${code} and courier_id is null`;
  }
  // finalizado gera o cashback; cancelado estorna
  if (status === "finalizado" || status === "cancelado") await settleOrderLoyalty(storeSlug, code, actor || only?.by || "sistema");
  // aviso no WhatsApp (só cardápio e telefone; a fila confere o resto)
  await queueOrderNotice(storeSlug, code, status);
  return true;
}

const fmt0800 = (d: string) => (/^0800\d{7}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : d);

/** Pedidos do cardápio que a loja precisa ver agora: pagos ou para pagar na entrega, ainda abertos. */
export type LiveOrder = Order & { customerOrders?: number; customerPhone: string; createdAtIso: string; scheduledForIso: string | null };

export async function listLiveOrders(storeSlug: string): Promise<LiveOrder[] | null> {
  const sql = await ready();
  if (!sql) return null;
  const rows = await sql<{
    id: string; code: string; customer_id: string; customer_name: string; customer_phone: string; type: "delivery" | "retirada" | "mesa"; tab_id: string | null; table_number: number | null;
    address: string | null; distance_km: string | null; delivery_fee_cents: number; items: CheckedOrder["lines"]; total_cents: number;
    payment_method: Order["payment"]["method"]; payment_status: "aprovado" | "na_entrega"; change_for_cents: number | null; status: OrderStatus;
    promised_min: number; created_at: Date; scheduled_for: Date | null; courier_id: string | null; origin: "cardapio" | "telefone" | "balcao" | "mesa" | "ifood" | "99food" | null;
    external: IfoodInfo | null; status_log: { status: string; at: string }[]; cashback_cents: number; prize_cents: number; loyalty: { prizeLabel?: string } | null;
  }[]>`
    select * from orders
    where store_slug = ${storeSlug}
      and payment_status in ('aprovado', 'na_entrega')
      and status not in ('finalizado', 'cancelado')
      and (created_at > now() - interval '18 hours' or scheduled_for > now() - interval '6 hours')
    order by coalesce(scheduled_for, created_at)`;
  // "Total de pedidos" da comanda: uma contagem só para todos os clientes na tela
  const ids = [...new Set(rows.filter((r) => r.type !== "mesa" && r.customer_id && !isMarketOrigin(r.origin)).map((r) => r.customer_id))];
  const counts = new Map(ids.length ? (await sql<{ customer_id: string; n: number }[]>`
    select customer_id, count(*)::int as n from orders
    where store_slug = ${storeSlug} and customer_id in ${sql(ids)} and payment_status in ('aprovado', 'na_entrega') and status <> 'cancelado'
    group by customer_id`).map((c) => [c.customer_id, c.n]) : []);
  const { delivery } = await getFlags(storeSlug);
  const links = await sql<{ app: string; ready_min: number | null }[]>`
    select 'ifood' as app, ready_min from ifood_stores where store_slug = ${storeSlug}
    union all select app, ready_min from od_stores where store_slug = ${storeSlug}`;
  return rows.map((r) => {
    const km = r.distance_km === null ? null : Number(r.distance_km);
    const band = km !== null ? quote(delivery.bands, delivery.settings, km) : null;
    let ifood = isMarketOrigin(r.origin) && r.external ? liveIfood(r.external) : undefined;
    const readyMin = links.find((l) => l.app === r.origin)?.ready_min;
    if (ifood && readyMin && r.status === "preparo") ifood = { ...ifood, autoReadyAt: autoReadyAt(r.status_log, r.scheduled_for, ifood, readyMin)?.toISOString() ?? null };
    if (ifood && stuckOnDelivery(r.status, r.status_log, ifood)) ifood = { ...ifood, canFinish: true };
    return {
      id: `db_${r.id}`,
      code: r.code,
      origin: r.origin ?? "cardapio",
      channel: ifood ? appOf(ifood) : ("proprio" as const),
      ...(ifood ? { ifood } : {}),
      status: r.status,
      type: r.type,
      // pedido do iFood não tem cadastro: um id só dele, para não misturar com outros
      customerId: ifood ? `ifood_${r.id}` : r.type === "mesa" ? `mesa_${r.tab_id}` : `db_${r.customer_id}`,
      ...(r.table_number ? { tableNumber: r.table_number } : {}),
      ...(counts.has(r.customer_id) && r.type !== "mesa" && !ifood ? { customerOrders: counts.get(r.customer_id) } : {}),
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
      ...(r.cashback_cents ? { cashbackCents: r.cashback_cents } : {}),
      ...(r.prize_cents ? { prizeCents: r.prize_cents, prizeLabel: r.loyalty?.prizeLabel } : {}),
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

/**
 * Código que já é de outro pedido da loja ganha um número novo, para o pedido novo não se misturar com o antigo.
 * Com a mesma chave é o mesmo pedido (novo Pix, envio repetido) e o código fica.
 */
export async function freeCode(storeSlug: string, code: string, token?: string): Promise<string> {
  const sql = await ready();
  if (!sql) return code;
  const prefix = /^([A-Za-z]{1,3})-/.exec(code)?.[1] ?? "F";
  let next = code;
  for (let i = 0; i < 40; i++) {
    const [hit] = await sql`select 1 from orders where store_slug = ${storeSlug} and code = ${next} and access_token is distinct from ${token ?? ""}`;
    if (!hit) return next;
    const size = i < 10 ? 1000 : 10000;
    next = `${prefix}-${Math.floor(size + Math.random() * size * 9)}`;
  }
  throw new Error("Não foi possível gerar o código do pedido.");
}

/** Rua sem número, complemento ou bairro: o que aparece para quem abre o link sem a chave. */
export function partialAddress(address: string): string {
  const street = address.split(/[,;(|\n]| [-–] /)[0].split(/\b(?:n[º°o]\.?|n\.|número|numero|s\/n|apto?|apartamento|bloco|casa|quadra|lote)(?=[\s\d.:]|$)/i)[0];
  const words = street.split(/\s+/).filter(Boolean);
  // o primeiro número encerra a rua, salvo quando faz parte do nome ("Rua 15 de Novembro")
  const end = words.findIndex((w, i) => /\d/.test(w) && words[i + 1]?.toLowerCase() !== "de");
  return (end < 0 ? words : words.slice(0, end)).join(" ");
}

/**
 * O pedido como a tela do cliente mostra. Com a chave do link vem também o que é pessoal
 * (endereço completo, primeiro nome, código de entrega e observações). Sem a chave, o
 * código curto é adivinhável: só a rua, sem nome nem telefone.
 */
export interface Tracking {
  code: string;
  status: OrderStatus;
  type: "delivery" | "retirada";
  payment: "aguardando" | "aprovado" | "na_entrega" | "recusado";
  method: PaymentMethod;
  createdAt: string;
  steps: { status: string; at: string }[];
  scheduledFor: string | null;
  etaMin: number;
  items: { qty: number; name: string; detail?: string; totalCents: number }[];
  subtotalCents: number;
  feeCents: number;
  discountCents: number;
  /** parte do desconto que veio do saldo de cashback */
  cashbackCents?: number;
  /** parte do desconto que veio do prêmio da roleta */
  prizeCents?: number;
  prizeLabel?: string;
  /** crédito que este pedido gerou (só para quem tem a chave) */
  earned?: { cents: number; expiresAt: string } | null;
  totalCents: number;
  changeForCents: number | null;
  address: string | null;
  /** true quando o link trouxe a chave certa */
  owner: boolean;
  firstName?: string;
  deliveryCode?: string;
}

/** Sem a chave, o pedido só abre por este número de dias. */
const OPEN_DAYS = 7;

export async function getTracking(storeSlug: string, code: string, token = ""): Promise<Tracking | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{
    status: OrderStatus; type: Tracking["type"]; payment_status: Tracking["payment"]; payment_method: PaymentMethod;
    created_at: Date; status_log: Tracking["steps"]; scheduled_for: Date | null; promised_min: number; items: CheckedOrder["lines"];
    delivery_fee_cents: number; total_cents: number; change_for_cents: number | null; address: string | null; cashback_cents: number; prize_cents: number; loyalty: { prizeLabel?: string } | null;
    customer_name: string; customer_phone: string; owner: boolean; recent: boolean;
  }[]>`
    select *, coalesce(access_token = ${token}, false) as owner,
      greatest(created_at, coalesce(scheduled_for, created_at)) > now() - make_interval(days => ${OPEN_DAYS}) as recent
    from orders where store_slug = ${storeSlug} and code = ${code} and origin not in ('ifood', '99food', 'mesa')`;
  if (!r || (!r.owner && !r.recent)) return null;
  const items = r.items.map((l) => {
    // a observação é texto livre do cliente: só para quem tem a chave
    const detail = r.owner ? l.detail : l.detail?.replace(/(^|; )obs: [\s\S]*$/, "");
    return { qty: l.qty, name: l.name, ...(detail ? { detail } : {}), totalCents: l.qty * l.unitCents };
  });
  const subtotalCents = items.reduce((t, l) => t + l.totalCents, 0);
  return {
    code,
    status: r.status,
    type: r.type,
    payment: r.payment_status,
    method: r.payment_method,
    createdAt: r.created_at.toISOString(),
    // só status e horário: o registro também guarda quem da equipe mexeu
    steps: r.status_log.map(({ status, at }) => ({ status, at })),
    scheduledFor: r.scheduled_for?.toISOString() ?? null,
    etaMin: r.promised_min,
    items,
    subtotalCents,
    feeCents: r.delivery_fee_cents,
    discountCents: Math.max(0, subtotalCents + r.delivery_fee_cents - r.total_cents),
    cashbackCents: r.cashback_cents,
    prizeCents: r.prize_cents,
    prizeLabel: r.loyalty?.prizeLabel,
    totalCents: r.total_cents,
    changeForCents: r.payment_method === "dinheiro" ? r.change_for_cents : null,
    address: r.type !== "delivery" || !r.address ? null : r.owner ? r.address : partialAddress(r.address),
    owner: r.owner,
    ...(r.owner ? { earned: await earnedByOrder(storeSlug, code) } : {}),
    ...(r.owner ? { firstName: r.customer_name.split(" ")[0] || undefined, deliveryCode: r.customer_phone.slice(-4) || undefined } : {}),
  };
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
    select address from orders where store_slug = ${storeSlug} and customer_phone = ${p} and origin not in ('ifood', '99food') and address is not null
    group by address order by max(created_at) desc limit 3`;
  if (!c && addrs.length === 0) return null;
  return { name: c ? `${c.first_name} ${c.last_name}`.trim() : "", addresses: addrs.map((a) => a.address) };
}

/** Código curto e único para o pedido da loja (T de telefone, B de balcão, M de mesa). */
export async function newStaffCode(storeSlug: string, prefix: "T" | "B" | "M"): Promise<string> {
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
