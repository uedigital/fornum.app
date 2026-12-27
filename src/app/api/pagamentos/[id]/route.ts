import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { markPaid } from "@/lib/data/orders";
import { externalRef, getOrder, mpCredentials, toPublic } from "@/lib/payments/mercadopago";
import { fail, mpFailure } from "../shared";

/** A tela do Pix consulta aqui a cada poucos segundos até o pagamento cair. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/pagamentos/[id]">) {
  const { id } = await ctx.params;
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  const pedido = req.nextUrl.searchParams.get("pedido") ?? "";
  if (!store) return fail(404, "Loja não encontrada.");
  const cred = mpCredentials(store);
  if (!cred) return fail(503, "nao_configurado");
  try {
    const order = await getOrder(cred.accessToken, id);
    // só devolve o pagamento se for desse pedido dessa loja
    if (order.external_reference !== externalRef(store, pedido)) return fail(404, "Pagamento não encontrado.");
    const pub = toPublic(order);
    if (pub.status === "aprovado") await markPaid(store.slug, pedido, order.id);
    return Response.json(pub);
  } catch (e) {
    return mpFailure(e);
  }
}
