import { appName, art } from "@/lib/delivery-apps/apps";
import { geoText, hasUf } from "./address";
import { money, km } from "./money";
import { dueCents } from "./order-format";
import type { Courier, Order, Store } from "./types";

/** Destino da rota: sem complemento e referência, e com a cidade da loja só quando o endereço não diz a cidade. */
const destination = (store: Store, address: string) => (hasUf(geoText(address)) ? geoText(address) : `${geoText(address)}, ${store.city}`);

/**
 * Rota no Google Maps pelo link oficial de URL do Maps (sem chave de API). Sem origem: o Maps parte de onde o
 * motoboy está, o que serve também quando ele leva mais de um pedido na mesma saída.
 */
export function routeUrl(store: Store, address: string): string {
  const p = new URLSearchParams({
    api: "1",
    destination: destination(store, address),
    travelmode: "driving",
  });
  return `https://www.google.com/maps/dir/?${p.toString()}`;
}

/** Rota no Waze: abre o app (ou a página do Waze) já navegando até o endereço. */
export function wazeUrl(store: Store, address: string): string {
  return `https://waze.com/ul?${new URLSearchParams({ q: destination(store, address), navigate: "yes" }).toString()}`;
}

/** Rota no Apple Maps (iPhone): parte de onde o motoboy está, de carro. */
export function appleMapsUrl(store: Store, address: string): string {
  return `https://maps.apple.com/?${new URLSearchParams({ daddr: destination(store, address), dirflg: "d" }).toString()}`;
}

/** O que o motoboy cobra na porta. */
export function collectText(o: Order): string {
  const p = o.payment;
  if (p.channel === "online") return o.ifood ? `Já pago ${art(o.ifood).pelo} ${appName(o.ifood)}. Não cobrar.` : "Já pago online. Não cobrar.";
  const due = dueCents(o);
  if (p.method === "maquininha") return `Cobrar ${money(due)} na maquininha (${p.cardOnDelivery === "debito" ? "débito" : "crédito"}).`;
  return p.changeForCents
    ? `Cobrar ${money(due)} em dinheiro. Levar troco para ${money(p.changeForCents)} (${money(p.changeForCents - due)}).`
    : `Cobrar ${money(due)} em dinheiro, sem troco.`;
}

/** Resumo mandado ao motoboy quando o pedido sai. Não leva o telefone do cliente: o código de entrega são os 4 últimos dígitos dele. */
export function courierMessage(o: Order, courier: Courier, store: Store, appUrl: string): string {
  return [
    `${courier.name}, pedido ${o.code} saiu para você.`,
    `Cliente: ${o.customerName}`,
    `Endereço: ${o.address ?? "ver com a loja"}`,
    o.distanceKm !== null ? `Distância: ${km(o.distanceKm)}. Seu repasse: ${money(o.courierPayoutCents)}.` : "",
    collectText(o),
    o.address ? `Rota: ${routeUrl(store, o.address)}` : "",
    o.ifood?.notes ? `Observação: ${o.ifood.notes}` : "",
    o.ifood?.localizer
      ? o.ifood.app
        ? `Localizador da ${appName(o.ifood)}: ${o.ifood.localizer}.`
        : `Telefone do cliente pelo iFood: ${o.customerPhone ?? "0800 do iFood"}, localizador ${o.ifood.localizer}.`
      : "",
    !o.ifood
      ? `Na entrega, peça ao cliente o código (4 últimos números do celular dele) e finalize aqui: ${appUrl}`
      : o.ifood.app
        ? `Na entrega, peça ao cliente o código de entrega da ${appName(o.ifood)} e finalize aqui: ${appUrl}`
        : `Depois de entregar, marque aqui: ${appUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Link do WhatsApp com a mensagem pronta (fase atual, sem API: a loja só aperta enviar). */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/55${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/** Código de entrega do canal próprio: os 4 últimos dígitos do celular do cliente (mesmo protocolo dos marketplaces). */
export function deliveryCode(phone: string): string {
  return phone.replace(/\D/g, "").slice(-4);
}
