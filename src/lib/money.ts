import type { Cents } from "./types";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** R$ 1.032,00 (espaço normal, não o espaço fino do Intl) */
export function money(cents: Cents): string {
  return brl.format(cents / 100).replace(/\u00a0/g, " ");
}

/** +R$ 1,00 / −R$ 5,00 (sinal de menos tipográfico) */
export function signedMoney(cents: Cents): string {
  if (cents === 0) return money(0);
  return (cents > 0 ? "+" : "−") + money(Math.abs(cents));
}

export function km(value: number): string {
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";
}

/** "45,00" → 4500. Aceita vírgula ou ponto. Devolve null se não for número. */
export function parseCents(input: string): Cents | null {
  const clean = input.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (clean === "" || clean === "-") return null;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function centsToInput(cents: Cents): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
