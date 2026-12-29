// Taxas de pagamento (maquininha e Mercado Pago). Sem acesso ao banco: usado no servidor e na tela.

import type { FinanceSettings } from "@/lib/data/flags";

export interface CardTier { fromCents: number; debitPct: number; creditPct: number }

/** Tabela da maquininha da loja (Visa e Mastercard, recebimento em 1 dia útil, já com antecipação). */
export const CARD_TIERS_DEFAULT: CardTier[] = [
  { fromCents: 0, debitPct: 1.37, creditPct: 3.15 },
  { fromCents: 2_000_000, debitPct: 0.85, creditPct: 2.89 },
  { fromCents: 4_000_000, debitPct: 0.79, creditPct: 2.79 },
  { fromCents: 8_000_000, debitPct: 0.75, creditPct: 2.69 },
];

/** Faixa da maquininha que vale para um mês com esse faturamento. */
export function cardTierFor(s: FinanceSettings, monthSalesCents = 0): CardTier {
  const tiers = [...(s.cardTiers?.length ? s.cardTiers : CARD_TIERS_DEFAULT)].sort((a, b) => a.fromCents - b.fromCents);
  return tiers.filter((t, i) => i === 0 || monthSalesCents > t.fromCents).at(-1)!;
}

/** Taxa média da maquininha, pela faixa do faturamento e pela mistura de débito, crédito, Pix e vale. */
export function cardFeePct(s: FinanceSettings, monthSalesCents = 0) {
  const t = cardTierFor(s, monthSalesCents);
  const mix = s.mixDebitPct + s.mixCreditPct + s.mixPixPct + s.mixVoucherPct || 1;
  return (t.debitPct * s.mixDebitPct + t.creditPct * s.mixCreditPct + s.cardPixPct * s.mixPixPct + s.voucherPct * s.mixVoucherPct) / mix;
}
