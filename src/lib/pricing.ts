// Preço sugerido: cobre o custo dos insumos (ficha técnica), a parte dos custos fixos de cada pizza,
// as taxas de cartão e Pix, o imposto e ainda sobra o lucro desejado (20% por padrão).
//
//   preço = (insumos + custo fixo por pizza) ÷ (1 − taxa − imposto − lucro)
//
// Exemplo: insumos R$ 14, fixo R$ 9, taxa 3%, imposto 6%, lucro 20% → (14 + 9) ÷ 0,71 = R$ 32,39 → R$ 32,90.

export interface PriceInput {
  cmvCents: number;
  fixedPerUnitCents: number;
  feePct: number;
  taxPct: number;
  profitPct: number;
  priceCents: number;
}

export interface PriceResult {
  costCents: number;
  /** preço mínimo para dar o lucro desejado, arredondado para cima em ,90 */
  suggestedCents: number | null;
  /** lucro que sobra no preço de hoje, em % da venda */
  marginPct: number | null;
  status: "ok" | "abaixo" | "sem_ficha" | "impossivel";
}

/** Sobe para o próximo valor terminado em ,90 (R$ 32,39 → R$ 32,90; R$ 32,95 → R$ 33,90). */
export function roundTo90(cents: number) {
  const reais = Math.floor(cents / 100);
  const cand = reais * 100 + 90;
  return cand >= cents ? cand : cand + 100;
}

export function priceFor(i: PriceInput): PriceResult {
  const costCents = Math.round(i.cmvCents + i.fixedPerUnitCents);
  if (i.cmvCents <= 0) return { costCents, suggestedCents: null, marginPct: null, status: "sem_ficha" };
  const share = 1 - (i.feePct + i.taxPct + i.profitPct) / 100;
  const marginPct = i.priceCents > 0 ? (1 - (i.feePct + i.taxPct) / 100 - costCents / i.priceCents) * 100 : null;
  if (share <= 0.05) return { costCents, suggestedCents: null, marginPct, status: "impossivel" };
  const suggestedCents = roundTo90(costCents / share);
  return { costCents, suggestedCents, marginPct, status: marginPct !== null && marginPct >= i.profitPct - 0.05 ? "ok" : "abaixo" };
}
