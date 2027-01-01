// Negociação do iFood (HANDSHAKE_DISPUTE). Pode ser importado no navegador.

/** Resposta que a loja pode propor no lugar de aceitar ou recusar. */
export type DisputeOffer =
  | { id: string; type: "REFUND" | "BENEFIT"; maxCents: number }
  | { id: string; type: "ADDITIONAL_TIME"; minutes: number[]; reasons: string[] };

/** O que a loja vê e pode responder. */
export interface Dispute {
  id: string;
  code: string;
  customer: string;
  action: string;
  message: string;
  /** ISO: depois disso o iFood decide sozinho */
  expiresAt: string | null;
  timeoutAction: string;
  canReject: boolean;
  /** com lista, aceitar pede um destes motivos */
  acceptReasons: string[];
  items: { name: string; qty: number; cents: number; reason: string }[];
  photos: number;
  offers: DisputeOffer[];
}

export type DisputeAnswer =
  | { resposta: "aceitar"; motivo?: string; detalhe?: string }
  | { resposta: "recusar"; motivo: string }
  | { resposta: "propor"; oferta: string; valorCents?: number; minutos?: number; motivo?: string };

const ACTION: Record<string, string> = {
  CANCELLATION: "cancelar o pedido",
  PARTIAL_CANCELLATION: "cancelar parte do pedido",
  PROPOSED_AMOUNT_REFUND: "receber um reembolso",
  PROPOSED_ADDITIONAL_TIME: "uma resposta sobre o atraso",
};
export const actionText = (a: string) => ACTION[a] ?? "negociar o pedido";

/** O que acontece se ninguém responder a tempo. */
export const timeoutText = (t: string) =>
  t === "ACCEPT_CANCELLATION" ? "Sem resposta, o iFood cancela o pedido." : t === "REJECT_CANCELLATION" ? "Sem resposta, o pedido segue valendo." : "Sem resposta, a negociação é encerrada.";

const REASON: Record<string, string> = {
  HIGH_STORE_DEMAND: "Loja com muito movimento",
  STORE_SYSTEM_ISSUES: "Problema no sistema da loja",
  LACK_OF_DRIVERS: "Falta de entregador",
  OPERATIONAL_ISSUES: "Problema na operação",
  ORDER_OUT_FOR_DELIVERY: "O pedido já saiu para entrega",
  DRIVER_IS_ALREADY_AT_THE_ADDRESS: "O entregador já está no endereço",
  STORE_INTERNAL_DIFFICULTIES: "Dificuldade interna da loja",
  OTHER_REASONS: "Outro motivo",
};
export const reasonText = (r: string) => REASON[r] ?? r;
