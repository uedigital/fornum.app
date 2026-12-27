import type { NextRequest } from "next/server";
import { validWebhookSignature } from "@/lib/payments/mercadopago";

/**
 * Aviso do Mercado Pago quando um pagamento muda (evento "Order").
 * Configurar em Suas integrações > Webhooks com a URL
 * https://<domínio>/api/webhooks/mercadopago e copiar a assinatura secreta
 * para MP_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook sem assinatura configurada", { status: 503 });
  const dataId = req.nextUrl.searchParams.get("data.id");
  const ok = validWebhookSignature(secret, req.headers.get("x-signature"), req.headers.get("x-request-id"), dataId);
  if (!ok) return new Response("assinatura inválida", { status: 401 });
  const event = (await req.json().catch(() => null)) as { action?: string; data?: { id?: string; status?: string } } | null;
  // Sem banco ainda: só registra. Com os pedidos gravados, aqui o pedido muda
  // de "aguardando pagamento" para "em análise" na loja, mesmo se o cliente
  // fechar a tela do Pix.
  console.info("[mercadopago:webhook]", event?.action, event?.data?.id, event?.data?.status);
  return new Response(null, { status: 200 });
}
