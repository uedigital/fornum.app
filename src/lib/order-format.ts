import { appName, art } from "./delivery-apps/apps";
import { money } from "./money";
import type { Order, Payment } from "./types";

export function clock(minSinceOpen: number, open = 18 * 60 + 30): string {
  const t = (((open + minSinceOpen) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function paymentLabel(p: Payment): { text: string; tone: "ok" | "neutral" | "alert" } {
  if (p.method === "99food") return { text: "Pago na 99Food", tone: "ok" };
  if (p.method === "ifood") return p.channel === "online" ? { text: "Pago no iFood", tone: "ok" } : { text: "Pagamento com o entregador do iFood", tone: "neutral" };
  if (p.channel === "online") {
    if (p.status === "recusado") return { text: "Pagamento recusado", tone: "alert" };
    if (p.status === "pendente") return { text: p.method === "pix" ? "Aguardando Pix" : "Aguardando cartão", tone: "neutral" };
    return { text: p.method === "pix" ? "Pix pago" : "Cartão aprovado", tone: "ok" };
  }
  if (p.method === "maquininha") return { text: `Na entrega: maquininha, ${p.cardOnDelivery === "debito" ? "débito" : "crédito"}`, tone: "neutral" };
  return {
    text: p.changeForCents ? `Na entrega: dinheiro, troco para ${money(p.changeForCents)}` : "Na entrega: dinheiro, sem troco",
    tone: "neutral",
  };
}

/** Pagamento de um pedido: no iFood a forma na entrega vale o que falta cobrar. */
export function orderPayment(o: Order): { text: string; tone: "ok" | "neutral" | "alert" } {
  const pay = paymentLabel(o.payment);
  const x = o.ifood;
  if (o.payment.method === "ifood" || o.payment.method === "99food") return pay;
  if (!x) {
    const here = o.type === "retirada" ? "Na retirada: " : o.type === "mesa" ? "Na mesa: " : "Na entrega: ";
    return { ...pay, text: pay.text.replace("Na entrega: ", here) };
  }
  const where = o.type === "retirada" ? "na retirada" : "na entrega";
  const part = x.payment.prepaidCents > 0 ? ` (o resto já foi pago ${art(x).no} ${appName(x)})` : "";
  return { text: `Cobrar ${where}: ${money(dueCents(o))}, ${pay.text.replace("Na entrega: ", "")}${part}`, tone: "neutral" };
}

/** O que se cobra na porta. No iFood é só o que ficou pendente, que pode ser diferente da venda da loja. */
export function dueCents(o: Order): number {
  return (o.payment.method !== "ifood" && o.payment.method !== "99food" && o.ifood?.payment.pendingCents) || o.totalCents;
}

/** Bebida pelo nome, para itens sem categoria: vai para o balcão, não para a cozinha. */
export const isDrinkName = (name: string) => /600 ?ml|1 ?l\b|lata|refri|coca|guaran|pepsi/i.test(name);

export function lateBy(o: Order, nowMin: number): number {
  if (o.status !== "preparo" && o.status !== "entrega") return 0;
  return Math.max(0, nowMin - o.createdAt - o.promisedMin);
}

/** Minutos desde a abertura (18:30) pelo relógio de Brasília. Antes da abertura dá negativo. */
export function realNow(open = 18 * 60 + 30): number {
  const [h, m] = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).split(":").map(Number);
  return h * 60 + m - open;
}
