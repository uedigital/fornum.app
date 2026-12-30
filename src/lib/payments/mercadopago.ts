// Só no servidor: fala com a API de Orders do Mercado Pago.
// Docs: https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/create-order/post

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Store } from "@/lib/types";

// MP_API_BASE só serve para testes com um servidor falso
const API = process.env.MP_API_BASE ?? "https://api.mercadopago.com";

/**
 * Credencial da loja. Hoje vem da variável MP_ACCESS_TOKEN (só a Hugo's).
 * Com várias pizzarias, cada loja conecta a própria conta por OAuth e o
 * token fica guardado por loja no banco; só esta função muda.
 */
export function mpCredentials(_store: Store): { accessToken: string } | null {
  const accessToken = process.env.MP_ACCESS_TOKEN;
  return accessToken ? { accessToken } : null;
}

/**
 * Regra única do pagamento online: chave pública (tela) e token da loja (servidor). Sem os dois, só na entrega
 * ou retirada. Vale para o cardápio, o servidor do pedido, o atendente e as configurações.
 */
export const onlinePayOn = (store: Store) => !!mpCredentials(store) && !!process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;

/** Status que as telas do Fornum entendem. */
export type PayStatus = "aprovado" | "aguardando" | "recusado" | "vencido";

export interface PublicPayment {
  id: string;
  status: PayStatus;
  detail: string;
  pix?: { qrCode: string; qrBase64: string; ticketUrl: string | null };
}

interface MpPaymentMethod {
  id?: string;
  type?: string;
  qr_code?: string;
  qr_code_base64?: string;
  ticket_url?: string;
}
interface MpOrder {
  id: string;
  status: string;
  status_detail: string;
  external_reference?: string;
  transactions?: { payments?: { id: string; status: string; status_detail: string; payment_method?: MpPaymentMethod }[] };
}

export class MpError extends Error {
  constructor(public httpStatus: number, public body: unknown) {
    super(`Mercado Pago respondeu ${httpStatus}`);
  }
}

async function mp<T>(token: string, path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(API + path, { ...init, headers, cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new MpError(res.status, body);
  return body as T;
}

export function toPublic(o: MpOrder): PublicPayment {
  const pay = o.transactions?.payments?.[0];
  const pm = pay?.payment_method;
  let status: PayStatus;
  if (o.status === "processed") status = "aprovado";
  else if (["created", "processing", "action_required"].includes(o.status)) status = "aguardando";
  else if (o.status_detail === "expired") status = "vencido";
  else status = "recusado";
  return {
    id: o.id,
    status,
    detail: pay?.status_detail ?? o.status_detail,
    pix: pm?.qr_code ? { qrCode: pm.qr_code, qrBase64: pm.qr_code_base64 ?? "", ticketUrl: pm.ticket_url ?? null } : undefined,
  };
}

export interface OrderItem {
  title: string;
  qty: number;
  unitCents: number;
}

const amount = (cents: number) => (cents / 100).toFixed(2);

/** Só letras, números, hífen e sublinhado, até 64 caracteres (regra do Mercado Pago). */
export const externalRef = (store: Store, code: string) => `${store.slug}_${code}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);

function baseBody(store: Store, code: string, totalCents: number, items: OrderItem[]) {
  return {
    type: "online",
    processing_mode: "automatic",
    external_reference: externalRef(store, code),
    total_amount: amount(totalCents),
    description: `Pedido ${code} na ${store.name}`,
    items: items.map((i) => ({ title: i.title.slice(0, 256), unit_price: amount(i.unitCents), quantity: i.qty })),
    config: { location: { state_id: `BR-${store.state}` } },
  };
}

export interface Payer {
  email: string;
  firstName?: string;
  lastName?: string;
  /** Só números, com DDD. */
  phone?: string;
}

const payerBody = (p: Payer) => ({
  email: p.email,
  first_name: p.firstName,
  last_name: p.lastName,
  phone: p.phone ? { area_code: p.phone.slice(0, 2), number: p.phone.slice(2) } : undefined,
});

export function createPixOrder(token: string, store: Store, code: string, attempt: number, totalCents: number, items: OrderItem[], payer: Payer) {
  const body = {
    ...baseBody(store, code, totalCents, items),
    payer: payerBody(payer),
    transactions: {
      payments: [{ amount: amount(totalCents), payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: PIX_EXPIRATION }],
    },
  };
  return mp<MpOrder>(token, "/v1/orders", { method: "POST", body: JSON.stringify(body), idempotencyKey: `pix-${externalRef(store, code)}-${attempt}` });
}

export interface CardData {
  token: string;
  payment_method_id: string;
  installments: number;
  payer: { email?: string; identification?: { type: string; number: string } };
}

export function createCardOrder(token: string, store: Store, code: string, totalCents: number, items: OrderItem[], card: CardData, customer: Payer | null) {
  const body = {
    ...baseBody(store, code, totalCents, items),
    payer: { ...(customer ? payerBody(customer) : {}), email: card.payer.email ?? customer?.email, identification: card.payer.identification },
    transactions: {
      payments: [
        {
          amount: amount(totalCents),
          payment_method: { id: card.payment_method_id, type: "credit_card", token: card.token, installments: card.installments, statement_descriptor: store.statementName },
        },
      ],
    },
  };
  // o token do cartão é de uso único, então serve de chave de idempotência
  return mp<MpOrder>(token, "/v1/orders", { method: "POST", body: JSON.stringify(body), idempotencyKey: `card-${card.token}` });
}

export const getOrder = (token: string, id: string) => mp<MpOrder>(token, `/v1/orders/${encodeURIComponent(id)}`);

/** O Mercado Pago exige no mínimo 30 minutos para o Pix vencer. */
export const PIX_EXPIRATION = "PT30M";

/**
 * Confere a assinatura do webhook (cabeçalho x-signature).
 * Molde: id:[data.id em minúsculas];request-id:[x-request-id];ts:[ts];
 */
export function validWebhookSignature(secret: string, signature: string | null, requestId: string | null, dataId: string | null): boolean {
  if (!signature) return false;
  const parts = Object.fromEntries(signature.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;
  let manifest = "";
  if (dataId) manifest += `id:${dataId.toLowerCase()};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
