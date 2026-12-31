// Traduz o pedido do Open Delivery (GET /v1/orders/{id}) para o pedido do Fornum.
// Campos conforme a doc da 99Food (docs/99food-api.md); leitura tolerante até haver pedido de teste real.

import { cents, date, list, mapItems, num, obj, str, type MappedOrder } from "@/lib/ifood/map";
import type { MenuDoc } from "@/lib/menu-price";
import type { OdAppId } from "./apps";
import { APP_NAME } from "./apps";

type OdMapped = Omit<MappedOrder, "method"> & { method: OdAppId | "dinheiro" | "maquininha"; merchantId: string };

export function mapOrder(app: OdAppId, raw: unknown, menu: Pick<MenuDoc, "products">, drinkCategories: Set<string> = new Set()): OdMapped {
  const o = obj(raw);
  const delivery = obj(o.delivery);
  const customer = obj(o.customer);
  const phone = obj(customer.phone);
  const total = obj(o.total);
  const payments = obj(o.payments);
  const orderType = str(o.type, 20).toUpperCase() || "DELIVERY";
  const type = orderType === "DELIVERY" ? "delivery" : "retirada";
  const deliveredBy = type !== "delivery" ? null : str(delivery.deliveredBy, 20).toUpperCase() === "MERCHANT" ? "MERCHANT" : "IFOOD";

  // extraInfo: "localizador: 123; código de retirada: 6795; precisa de talheres: sim"
  let localizer: string | null = null;
  let pickup: string | null = null;
  let cutlery: string | null = null;
  const rest: string[] = [];
  for (const part of str(o.extraInfo, 600).split(";").map((x) => x.trim()).filter(Boolean)) {
    const [k, ...v] = part.split(":");
    const key = k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const value = v.join(":").trim();
    if (value && (key === "localizador" || key === "locator")) localizer = value.slice(0, 20);
    else if (value && (key === "codigo de retirada" || key === "pickup code")) pickup = value.slice(0, 20);
    else if (value && (key === "precisa de talheres" || key === "cutlery")) cutlery = value.slice(0, 20);
    else rest.push(part);
  }

  const a = obj(delivery.deliveryAddress);
  const street = str(a.formattedAddress) || [str(a.street), str(a.number)].filter(Boolean).join(", ");
  const extras = [str(a.complement), str(a.district), str(a.reference) && `ref.: ${str(a.reference)}`, !str(a.formattedAddress) && str(a.city)]
    .filter((x): x is string => !!x && !street.includes(x));
  const address = type === "delivery" ? [street, ...extras].filter(Boolean).join(" - ").slice(0, 300) || null : null;
  const lat = num(obj(a.coordinates).latitude);
  const lng = num(obj(a.coordinates).longitude);

  // o mesmo vínculo do iFood (código externo ou nome); preço e nome são sempre os do app
  const items = list(o.items);
  const lines = mapItems(
    items.map((it) => ({ ...it, unitPrice: num(it.unitPrice), totalPrice: it.totalPrice === undefined ? undefined : num(it.totalPrice), externalCode: it.externalCode, observations: it.specialInstructions ?? it.observations })),
    menu,
    drinkCategories,
  );
  const itemsCents = total.itemsPrice !== undefined ? cents(total.itemsPrice) : lines.reduce((t, l) => t + l.qty * l.unitCents, 0);

  const fees = list(o.otherFees);
  const feeSum = (t: string) => fees.filter((f) => str(f.type, 20).toUpperCase() === t).reduce((s, f) => s + cents(f.price), 0);
  const deliveryFeeCents = feeSum("DELIVERY_FEE");
  let marketCents = 0;
  let merchantCents = 0;
  let discountCents = 0;
  for (const d of list(o.discounts)) {
    discountCents += cents(d.amount);
    for (const s of list(d.sponsorshipValues)) {
      const who = str(s.name, 40).toUpperCase();
      if (who === "MARKETPLACE") marketCents += cents(s.amount);
      else if (who === "MERCHANT" || who === "CHAIN") merchantCents += cents(s.amount);
    }
  }
  const additionalFeesCents = fees.filter((f) => str(f.type, 20).toUpperCase() !== "DELIVERY_FEE").reduce((s, f) => s + cents(f.price), 0);
  const benefitsCents = total.discount !== undefined ? cents(total.discount) : discountCents;
  const orderAmountCents = total.orderAmount !== undefined ? cents(total.orderAmount) : itemsCents + deliveryFeeCents + additionalFeesCents - benefitsCents;

  const methods = list(payments.methods).map((m) => ({
    method: str(m.method, 40).toUpperCase(),
    type: str(m.type, 20).toUpperCase(),
    valueCents: cents(m.value),
    changeForCents: num(m.changeFor) ? cents(m.changeFor) : null,
    brand: str(m.brand, 30) || null,
  }));
  const offline = methods.filter((m) => m.type === "PENDING");
  // com entregador da plataforma a loja não recebe nada na porta, mesmo que o cliente pague em dinheiro ao entregador
  const pendingCents = deliveredBy === "IFOOD" ? 0 : payments.pending !== undefined ? cents(payments.pending) : offline.reduce((t, m) => t + m.valueCents, 0);
  const cash = offline.find((m) => m.method === "CASH");
  const method = pendingCents <= 0 ? app : cash ? "dinheiro" : "maquininha";

  // venda da loja: itens menos o desconto que ela banca, mais a entrega só quando o motoboy é dela
  const ownFeeCents = deliveredBy === "MERCHANT" ? deliveryFeeCents : 0;
  const createdAt = date(o.createdAt) ?? new Date();
  const scheduled = str(o.orderTiming).toUpperCase() === "SCHEDULED";
  const eta = date(delivery.estimatedDeliveryDateTime) ?? date(obj(o.takeout).takeoutDateTime);
  const scheduledFor = scheduled ? (eta ?? date(o.preparationStartDateTime)) : null;
  const minutes = eta && !scheduledFor ? Math.round((eta.getTime() - createdAt.getTime()) / 60000) : 0;
  const displayId = str(o.displayId, 20).replace(/[^A-Za-z0-9]/g, "").slice(0, 10) || str(o.id, 40).replace(/[^A-Za-z0-9]/g, "").slice(-6);
  const rawName = str(customer.name, 100);
  const number = str(phone.number, 30).replace(/\D/g, "");

  return {
    merchantId: str(obj(o.merchant).id, 80),
    // a 99Food mascara o nome com o texto "privacy protection"
    customerName: rawName && !/privacy protection/i.test(rawName) ? rawName : `Cliente ${APP_NAME[app]}`,
    customerPhone: number,
    type,
    address,
    coords: type === "delivery" && lat !== null && lng !== null && (lat !== 0 || lng !== 0) ? { lat, lng } : null,
    lines,
    deliveryFeeCents: ownFeeCents,
    totalCents: Math.max(0, itemsCents - merchantCents + ownFeeCents),
    method,
    paymentStatus: pendingCents <= 0 ? "aprovado" : "na_entrega",
    changeForCents: method === "dinheiro" && cash?.changeForCents && cash.changeForCents > pendingCents ? cash.changeForCents : null,
    createdAt,
    scheduledFor,
    promisedMin: minutes > 0 && minutes < 600 ? minutes : 40,
    info: {
      app,
      displayId,
      orderType,
      deliveredBy,
      // o código de entrega ao motoboy da plataforma não aparece (regra da homologação): só o de retirada no balcão
      pickupCode: type === "retirada" ? pickup : null,
      localizer: deliveredBy === "MERCHANT" ? localizer : null,
      cutlery,
      notes: rest.join("; ").slice(0, 400) || null,
      payment: { prepaidCents: Math.max(0, orderAmountCents - pendingCents), pendingCents, methods },
      benefits: { totalCents: benefitsCents, ifoodCents: marketCents, merchantCents },
      totals: { subTotalCents: itemsCents, deliveryFeeCents, benefitsCents, additionalFeesCents, orderAmountCents },
      waiting: null,
      notice: null,
      cancelReason: null,
      courierId: null,
      prepStartAt: scheduledFor ? (date(o.preparationStartDateTime)?.toISOString() ?? null) : null,
    },
  };
}
