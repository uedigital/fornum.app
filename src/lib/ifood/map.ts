// Traduz o pedido do iFood (GET /order/v1.0/orders/{id}) para o pedido do Fornum.
// Os nomes dos campos ainda precisam ser conferidos com um pedido de teste real: por isso, leitura tolerante.

import type { MenuDoc } from "@/lib/menu-price";
import { linkCodes } from "@/lib/short-link";
import type { IfoodInfo } from "@/lib/types";

type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
export const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
export const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
export const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : typeof obj(v).value !== "undefined" ? Number(obj(v).value) : NaN;
  return Number.isFinite(n) ? n : null;
};
/** reais (decimal) → centavos */
export const cents = (v: unknown) => Math.round((num(v) ?? 0) * 100);
export const date = (v: unknown) => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export interface MappedLine {
  name: string;
  detail?: string;
  note?: string;
  qty: number;
  unitCents: number;
  externalCode?: string;
  unlinked?: boolean;
  drink?: boolean;
  pick?: { productId: string };
}

export interface MappedOrder {
  customerName: string;
  customerPhone: string;
  type: "delivery" | "retirada";
  address: string | null;
  coords: { lat: number; lng: number } | null;
  lines: MappedLine[];
  deliveryFeeCents: number;
  totalCents: number;
  method: "ifood" | "dinheiro" | "maquininha";
  paymentStatus: "aprovado" | "na_entrega";
  changeForCents: number | null;
  createdAt: Date;
  scheduledFor: Date | null;
  promisedMin: number;
  info: IfoodInfo;
}

/** Nome comparável: sem maiúscula, acento, pontuação, "pizza" no começo e espaço sobrando. */
const plainName = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/^pizza /, "");

export function mapItems(raw: unknown, menu: Pick<MenuDoc, "products">, drinkCategories: Set<string>): MappedLine[] {
  const byCode = new Map<string, MenuDoc["products"][number]>();
  for (const p of menu.products) byCode.set(p.id.toLowerCase(), p);
  // o mesmo cálculo da tela do cardápio: vale mesmo para o cardápio que nunca foi salvo com os links
  const links = linkCodes(menu.products);
  for (const p of menu.products) byCode.set(links.get(p.id)!.toLowerCase(), p);
  // nome repetido no cardápio não casa com nenhum: melhor sem par do que no produto errado
  const byName = new Map<string, MenuDoc["products"][number] | null>();
  for (const p of menu.products) {
    const key = plainName(p.name);
    if (key) byName.set(key, byName.has(key) ? null : p);
  }
  return list(raw).map((it) => {
    const qty = Math.max(1, Math.round(num(it.quantity) ?? 1));
    const options = list(it.options);
    const total = num(it.totalPrice);
    // o total da linha já traz os adicionais; sem ele, soma o preço unitário com o das opções
    const unitCents = total !== null ? Math.round((total * 100) / qty) : cents(it.unitPrice) + Math.round(cents(it.optionsPrice) / qty);
    const detail = options
      .map((o) => {
        const q = num(o.quantity) ?? 1;
        const name = str(o.name, 80);
        return name ? `${q > 1 ? `${q}x ` : ""}${name}` : "";
      })
      .filter(Boolean)
      .join(", ")
      .slice(0, 400);
    const externalCode = str(it.externalCode, 60);
    const name = str(it.name, 120);
    // o cardápio do iFood pode ser outro: o par só serve aos relatórios. Nome e preço são sempre os do iFood.
    const product = (externalCode ? byCode.get(externalCode.toLowerCase()) : undefined) ?? byName.get(plainName(name)) ?? undefined;
    return {
      name: name || "Item sem nome",
      ...(detail ? { detail } : {}),
      ...(str(it.observations) ? { note: str(it.observations) } : {}),
      qty,
      unitCents,
      ...(externalCode ? { externalCode } : {}),
      // sem vínculo, quem decide se é bebida é o nome, como nos outros pedidos (orders.ts)
      ...(product ? { pick: { productId: product.id }, drink: drinkCategories.has(product.categoryId) } : { unlinked: true }),
    };
  });
}

export function mapOrder(raw: unknown, menu: Pick<MenuDoc, "products">, drinkCategories: Set<string> = new Set()): MappedOrder {
  const o = obj(raw);
  const delivery = obj(o.delivery);
  const customer = obj(o.customer);
  const phone = obj(customer.phone);
  const total = obj(o.total);
  const payments = obj(o.payments);
  const orderType = str(o.orderType, 20).toUpperCase() || "DELIVERY";
  const type = orderType === "DELIVERY" ? "delivery" : "retirada";
  const by = str(delivery.deliveredBy ?? o.deliveredBy, 20).toUpperCase();
  const deliveredBy = type !== "delivery" ? null : by === "MERCHANT" ? "MERCHANT" : "IFOOD";

  const a = obj(delivery.deliveryAddress);
  const street = str(a.formattedAddress) || [str(a.streetName), str(a.streetNumber)].filter(Boolean).join(", ");
  const extras = [str(a.complement), str(a.neighborhood), str(a.reference) && `ref.: ${str(a.reference)}`, !str(a.formattedAddress) && str(a.city)]
    .filter((x): x is string => !!x && !street.includes(x));
  const address = type === "delivery" ? [street, ...extras].filter(Boolean).join(" - ").slice(0, 300) || null : null;
  const lat = num(obj(a.coordinates).latitude);
  const lng = num(obj(a.coordinates).longitude);

  const lines = mapItems(o.items, menu, drinkCategories);
  const itemsCents = lines.reduce((t, l) => t + l.qty * l.unitCents, 0);
  const deliveryFeeCents = cents(total.deliveryFee);
  const totals = {
    subTotalCents: total.subTotal !== undefined ? cents(total.subTotal) : itemsCents,
    deliveryFeeCents,
    benefitsCents: cents(total.benefits),
    additionalFeesCents: cents(total.additionalFees),
    orderAmountCents: 0,
  };
  totals.orderAmountCents = total.orderAmount !== undefined ? cents(total.orderAmount) : totals.subTotalCents + deliveryFeeCents + totals.additionalFeesCents - totals.benefitsCents;

  const methods = list(payments.methods).map((m) => ({
    method: str(m.method, 40).toUpperCase(),
    type: str(m.type, 20).toUpperCase(),
    valueCents: cents(m.value),
    changeForCents: num(obj(m.cash).changeFor) ? cents(obj(m.cash).changeFor) : null,
    brand: str(obj(m.card).brand, 30) || null,
  }));
  const offline = methods.filter((m) => m.type === "OFFLINE" || (!m.type && m.method === "CASH"));
  const pendingCents = payments.pending !== undefined ? cents(payments.pending) : offline.reduce((t, m) => t + m.valueCents, 0);
  const prepaidCents = payments.prepaid !== undefined ? cents(payments.prepaid) : Math.max(0, totals.orderAmountCents - pendingCents);
  const cash = offline.find((m) => /CASH|DINHEIRO/.test(m.method));
  // com entregador do iFood, a loja não recebe nada na porta: não entra no caixa dela
  const method = pendingCents <= 0 || deliveredBy === "IFOOD" ? "ifood" : cash ? "dinheiro" : "maquininha";

  let sponsor = { ifoodCents: 0, merchantCents: 0 };
  for (const b of list(o.benefits))
    for (const s of list(b.sponsorshipValues)) {
      const who = str(s.name ?? s.description, 40).toUpperCase();
      if (who.includes("IFOOD")) sponsor = { ...sponsor, ifoodCents: sponsor.ifoodCents + cents(s.value) };
      else if (who.includes("MERCHANT") || who.includes("LOJA")) sponsor = { ...sponsor, merchantCents: sponsor.merchantCents + cents(s.value) };
    }

  // receita da loja: itens menos o desconto que a loja banca, mais a entrega só quando o motoboy é dela.
  // Taxa de serviço do iFood não é da loja; cupom bancado pelo iFood é repassado, então não reduz a venda.
  const ownFeeCents = deliveredBy === "MERCHANT" ? deliveryFeeCents : 0;
  const revenueCents = Math.max(0, totals.subTotalCents - sponsor.merchantCents + ownFeeCents);

  const createdAt = date(o.createdAt) ?? new Date();
  const schedule = obj(o.schedule);
  const scheduledFor =
    str(o.orderTiming).toUpperCase() === "SCHEDULED"
      ? (date(schedule.deliveryDateTimeStart) ?? date(delivery.deliveryDateTime) ?? date(obj(o.takeout).takeoutDateTime) ?? date(o.preparationStartDateTime))
      : null;
  const eta = date(delivery.deliveryDateTime) ?? date(obj(o.takeout).takeoutDateTime);
  const minutes = eta && !scheduledFor ? Math.round((eta.getTime() - createdAt.getTime()) / 60000) : 0;
  const notes = [str(o.extraInfo, 300), str(delivery.observations, 300), str(o.observations, 300)].filter(Boolean).join(" ").slice(0, 400);
  const displayId = str(o.displayId, 20).replace(/[^A-Za-z0-9]/g, "").slice(0, 10) || str(o.id, 40).replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase();

  return {
    customerName: str(customer.name, 100) || "Cliente iFood",
    customerPhone: str(phone.number, 30).replace(/\D/g, ""),
    type,
    address,
    coords: type === "delivery" && lat !== null && lng !== null && (lat !== 0 || lng !== 0) ? { lat, lng } : null,
    lines,
    deliveryFeeCents: ownFeeCents,
    totalCents: revenueCents,
    method,
    paymentStatus: pendingCents <= 0 ? "aprovado" : "na_entrega",
    changeForCents: method === "dinheiro" && cash?.changeForCents && cash.changeForCents > pendingCents ? cash.changeForCents : null,
    createdAt,
    scheduledFor,
    promisedMin: minutes > 0 && minutes < 600 ? minutes : 40,
    info: {
      displayId,
      orderType,
      deliveredBy,
      pickupCode: str(delivery.pickupCode ?? obj(o.takeout).pickupCode ?? o.pickupCode, 20) || null,
      localizer: str(phone.localizer, 20) || null,
      notes: notes || null,
      payment: { prepaidCents, pendingCents, methods },
      benefits: { totalCents: totals.benefitsCents, ...sponsor },
      totals,
      waiting: null,
      notice: null,
      cancelReason: null,
      courierId: null,
      prepStartAt: scheduledFor ? (date(o.preparationStartDateTime)?.toISOString() ?? null) : null,
    },
  };
}
