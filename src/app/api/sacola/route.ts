import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { abrirSacola } from "@/lib/atendente/sacola";

/** O cardápio do cliente busca a sacola montada pelo atendente, já com o preço de agora. */
export async function GET(req: NextRequest) {
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  const bag = store ? await abrirSacola(store.slug, req.nextUrl.searchParams.get("id") ?? "") : null;
  if (!bag) return Response.json({ erro: "Esta sacola venceu ou não existe. Monte o pedido pelo cardápio." }, { status: 404 });
  return Response.json(bag, { headers: { "Cache-Control": "no-store" } });
}
