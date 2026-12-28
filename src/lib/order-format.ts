import { money } from "./money";
import type { Order, Payment } from "./types";

export function clock(minSinceOpen: number, open = 18 * 60 + 30): string {
  const t = (((open + minSinceOpen) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function paymentLabel(p: Payment): { text: string; tone: "ok" | "neutral" | "alert" } {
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

export function lateBy(o: Order, nowMin: number): number {
  if (o.status !== "preparo" && o.status !== "entrega") return 0;
  return Math.max(0, nowMin - o.createdAt - o.promisedMin);
}

/** Minutos desde a abertura (18:30) pelo relógio de Brasília. Antes da abertura dá negativo. */
export function realNow(open = 18 * 60 + 30): number {
  const [h, m] = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).split(":").map(Number);
  return h * 60 + m - open;
}
