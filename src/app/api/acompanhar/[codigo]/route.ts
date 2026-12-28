import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { getTracking } from "@/lib/data/orders";

/** Andamento do pedido para a tela do cliente. Aberta, mas sem dados pessoais. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/acompanhar/[codigo]">) {
  await connection();
  const { codigo } = await ctx.params;
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store || !/^[A-Za-z0-9-]{1,20}$/.test(codigo)) return Response.json({ erro: "Pedido não encontrado." }, { status: 404 });
  const t = await getTracking(store.slug, codigo);
  if (!t) return Response.json({ erro: "Pedido não encontrado." }, { status: 404 });
  return Response.json(t, { headers: { "Cache-Control": "no-store" } });
}
