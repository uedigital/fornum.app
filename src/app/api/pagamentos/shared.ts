import { getStoreBySlug } from "@/lib/data";
import { MpError, mpCredentials, type OrderItem, type Payer } from "@/lib/payments/mercadopago";
import type { Store } from "@/lib/types";

export interface PayRequest {
  loja: string;
  pedido: string;
  totalCents: number;
  items: OrderItem[];
}

/** Cadastro do cliente que veio da tela; só passa adiante o que for válido. */
export function readCustomer(raw: unknown): Payer | null {
  const c = raw as { firstName?: unknown; lastName?: unknown; phone?: unknown; email?: unknown } | null;
  if (!c || typeof c.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email) || c.email.length > 128) return null;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const phone = typeof c.phone === "string" ? c.phone.replace(/\D/g, "") : "";
  return { email: c.email.trim(), firstName: str(c.firstName, 60), lastName: str(c.lastName, 60), phone: phone.length >= 10 && phone.length <= 11 ? phone : undefined };
}

export const fail = (status: number, erro: string) => Response.json({ erro }, { status });

/**
 * Confere o básico do pedido que veio da tela.
 * Ainda é o navegador que diz os itens e o total: quando os pedidos forem
 * gravados no banco, o servidor calcula o total a partir do cardápio.
 */
export async function readOrder(req: Request): Promise<{ store: Store; token: string; body: PayRequest & Record<string, unknown> } | Response> {
  const body = (await req.json().catch(() => null)) as (PayRequest & Record<string, unknown>) | null;
  if (!body || typeof body.loja !== "string" || typeof body.pedido !== "string" || !Array.isArray(body.items)) return fail(400, "Pedido incompleto.");
  if (!/^[A-Za-z0-9-]{1,20}$/.test(body.pedido)) return fail(400, "Código de pedido inválido.");
  const store = await getStoreBySlug(body.loja);
  if (!store) return fail(404, "Loja não encontrada.");
  const items = body.items.filter((i) => i && typeof i.title === "string" && Number.isInteger(i.qty) && i.qty > 0 && Number.isInteger(i.unitCents) && i.unitCents >= 0);
  const sum = items.reduce((t, i) => t + i.qty * i.unitCents, 0);
  if (items.length !== body.items.length || sum !== body.totalCents || sum <= 0) return fail(400, "O total não confere com os itens.");
  const cred = mpCredentials(store);
  if (!cred) return fail(503, "nao_configurado");
  return { store, token: cred.accessToken, body: { ...body, items } };
}

export function mpFailure(e: unknown) {
  if (e instanceof MpError) {
    console.error("[mercadopago]", e.httpStatus, JSON.stringify(e.body));
    // 4xx do Mercado Pago na criação de cartão costuma ser recusa ou dado inválido
    if (e.httpStatus >= 400 && e.httpStatus < 500) return Response.json({ status: "recusado", detail: detailOf(e.body) }, { status: 200 });
  } else console.error("[mercadopago]", e);
  return fail(502, "O Mercado Pago não respondeu. Tente de novo em instantes.");
}

function detailOf(body: unknown): string {
  const b = body as { errors?: { code?: string; message?: string }[]; message?: string } | null;
  return b?.errors?.[0]?.code ?? b?.message ?? "recusado";
}
