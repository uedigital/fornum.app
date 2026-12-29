import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { findByPhone } from "@/lib/data/orders";

/** A loja busca o cliente pelo telefone (nome e últimos endereços). Só com login. */
export async function GET(req: NextRequest) {
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  const found = await findByPhone(store.slug, req.nextUrl.searchParams.get("tel") ?? "");
  return Response.json({ cliente: found });
}
