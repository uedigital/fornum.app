// Nomes do caixa, usados no servidor e nas telas.

export type CashKind = "entrada" | "saida";
export type CashMethod = "dinheiro" | "pix" | "cartao";

export const REASONS: Record<CashKind, string[]> = {
  entrada: ["Troco inicial", "Venda no balcão", "Reforço de caixa", "Outra entrada"],
  saida: ["Pagamento de motoboy", "Compra do dia", "Sangria", "Outra saída"],
};
export const METHOD_LABEL: Record<CashMethod, string> = { dinheiro: "Dinheiro", pix: "Pix", cartao: "Cartão" };

