import type { MenuPick } from "@/lib/menu-price";
import { readAdIds, readUtm, type AdIds, type Utm } from "@/lib/track";

// Lado do navegador: o que as telas do cliente precisam para pagar pelo Mercado Pago.

/** Chave pública do Mercado Pago. Se o pagamento online está ligado, quem decide é o servidor (onlinePayOn). */
export const MP_PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? "";

export type PayStatus = "aprovado" | "aguardando" | "recusado" | "vencido";
export interface PayResult {
  id?: string;
  status: PayStatus;
  detail: string;
  /** código do pedido como foi gravado (o servidor troca se o da tela já existia) */
  codigo?: string;
  pix?: { qrCode: string; qrBase64: string; ticketUrl: string | null };
}

/** Pedido como o servidor confere: itens da sacola, entrega e previsão. A taxa e o total o servidor refaz. */
export interface OrderDraft {
  code: string;
  type: "delivery" | "retirada";
  address: string | null;
  distanceKm: number | null;
  etaMin: number;
  lines: { name: string; detail?: string; qty: number; unitCents: number; pick: MenuPick }[];
  changeForCents?: number | null;
  /** loja fechada: "abertura" ou o início do intervalo agendado (ms) */
  when?: "agora" | "abertura" | number;
  utm?: Utm | null;
  ads?: AdIds;
  /** chave do link de acompanhamento */
  token?: string;
}

export function draftFromCart(
  cart: { lines: { name: string; detail?: string; qty: number; unitCents: number; pick: MenuPick }[]; mode: "delivery" | "retirada"; address: { text: string; km: number } | null; store?: { slug: string } },
  code: string,
  etaMin: number,
  changeForCents?: number | null,
  when?: OrderDraft["when"],
): OrderDraft {
  return {
    code,
    type: cart.mode,
    address: cart.mode === "delivery" ? cart.address?.text ?? null : null,
    distanceKm: cart.mode === "delivery" ? cart.address?.km ?? null : null,
    etaMin,
    lines: cart.lines.map((l) => ({ name: l.name, detail: l.detail, qty: l.qty, unitCents: l.unitCents, pick: l.pick })),
    changeForCents: changeForCents ?? null,
    when: when ?? "agora",
    // de onde o cliente veio (UTM, anúncio ou site), para saber quais pedidos cada canal trouxe
    utm: cart.store ? readUtm(cart.store.slug) : null,
    ads: cart.store ? readAdIds(cart.store.slug) : undefined,
  };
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
