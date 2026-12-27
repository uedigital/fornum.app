// Lado do navegador: o que as telas do cliente precisam para pagar pelo Mercado Pago.

/** Chave pública do Mercado Pago. Sem ela, as telas ficam no modo demonstração. */
export const MP_PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? "";
export const mpEnabled = MP_PUBLIC_KEY !== "";

export type PayStatus = "aprovado" | "aguardando" | "recusado" | "vencido";
export interface PayResult {
  id?: string;
  status: PayStatus;
  detail: string;
  pix?: { qrCode: string; qrBase64: string; ticketUrl: string | null };
}

export interface PayItem {
  title: string;
  qty: number;
  unitCents: number;
}

/** Itens da sacola mais a taxa de entrega, na forma que o servidor confere. */
export function payItems(lines: { name: string; detail?: string; qty: number; unitCents: number }[], feeCents: number): PayItem[] {
  const items = lines.map((l) => ({ title: l.detail ? `${l.name} (${l.detail})` : l.name, qty: l.qty, unitCents: l.unitCents }));
  if (feeCents > 0) items.push({ title: "Taxa de entrega", qty: 1, unitCents: feeCents });
  return items;
}

/** Chama a API do Fornum. Devolve null quando o Mercado Pago não está configurado no servidor. */
export async function api(path: string, init?: RequestInit): Promise<PayResult | null> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 503 && body.erro === "nao_configurado") return null;
  if (!res.ok) throw new Error(body.erro ?? "Não foi possível falar com o Mercado Pago.");
  return body as PayResult;
}

/** Mensagens das recusas mais comuns de cartão. */
export function declineMessage(detail: string): string {
  const d = detail.toLowerCase();
  if (d.includes("insufficient") || d.includes("fund")) return "O cartão não tem limite para esse valor. Tente outro cartão ou pague com Pix.";
  if (d.includes("security_code") || d.includes("cvv")) return "O código de segurança não confere. Confira os dados do cartão.";
  if (d.includes("expir")) return "O cartão está vencido. Use outro cartão ou pague com Pix.";
  if (d.includes("call") || d.includes("authorize")) return "O banco pediu para você autorizar a compra. Ligue para o banco ou pague com Pix.";
  return "O cartão foi recusado pelo banco. Confira os dados, tente outro cartão ou pague com Pix.";
}
