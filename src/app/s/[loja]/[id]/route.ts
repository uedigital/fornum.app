import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";

/**
 * Link da sacola montada pelo atendente (minha-loja.fornum.com.br/s/<id> chega aqui pelo proxy).
 * Só leva ao cardápio; quem carrega os itens é o cardápio, por /api/sacola.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ loja: string; id: string }> }) {
  const { loja, id } = await params;
  const store = await getStoreBySlug(loja);
  if (!store || !/^[a-z0-9]{6,20}$/.test(id)) return new Response(null, { status: 302, headers: { Location: "/" } });
  const q = new URLSearchParams({ sacola: id, utm_source: "whatsapp", utm_medium: "atendente", utm_campaign: "sacola" });
  const path = req.headers.get("x-fornum-sub") === loja ? "/cardapio" : `/c/${loja}`;
  return new Response(null, { status: 302, headers: { Location: `${path}?${q}`, "Cache-Control": "no-store" } });
}
