import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { markPaid } from "@/lib/data/orders";
import { getOrder, mpCredentials, toPublic, validWebhookSignature } from "@/lib/payments/mercadopago";

/**
 * Aviso do Mercado Pago quando um pagamento muda (evento "Order").
 * Configurar em Suas integrações > Webhooks com a URL
 * https://<domínio>/api/webhooks/mercadopago e copiar a assinatura secreta
 * para MP_WEBHOOK_SECRET. Garante que o pedido entra no kanban mesmo se o
 * cliente fechar a tela do Pix antes de pagar.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook sem assinatura configurada", { status: 503 });
  const dataId = req.nextUrl.searchParams.get("data.id");
  const ok = validWebhookSignature(secret, req.headers.get("x-signature"), req.headers.get("x-request-id"), dataId);
  if (!ok) return new Response("assinatura inválida", { status: 401 });
  if (!dataId) return new Response(null, { status: 200 });
  // não confia no corpo do aviso: consulta o pedido no Mercado Pago
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return new Response(null, { status: 200 });
  try {
    const order = await getOrder(token, dataId);
    const ref = order.external_reference ?? "";
    const cut = ref.lastIndexOf("_");
    const store = cut > 0 ? await getStoreBySlug(ref.slice(0, cut)) : null;
    if (store && mpCredentials(store) && toPublic(order).status === "aprovado") await markPaid(store.slug, ref.slice(cut + 1), order.id);
  } catch (e) {
    console.error("[mercadopago:webhook]", e);
    return new Response("erro", { status: 500 }); // o Mercado Pago tenta de novo
  }
  return new Response(null, { status: 200 });
}
