import type { NextRequest } from "next/server";
import { getMenu, getStoreBySlug } from "@/lib/data";
import { linkCodes } from "@/lib/short-link";

/**
 * Link curto do produto (minha-loja.fornum.com.br/calabresa chega aqui pelo proxy).
 * Abre o cardápio com o produto aberto e marca a origem (UTM) para saber quais pedidos vieram do link.
 * UTMs que vierem no próprio link (…/calabresa?utm_campaign=natal) valem por cima das padrão.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ loja: string; codigo: string }> }) {
  const { loja, codigo } = await params;
  const store = await getStoreBySlug(loja);
  const sub = req.headers.get("x-fornum-sub") === loja;
  const menuPath = sub ? "/cardapio" : `/c/${loja}`;
  const to = new URL(menuPath, req.nextUrl.origin);
  if (!store) return Response.redirect(new URL("/", req.nextUrl.origin), 302);
  const menu = await getMenu(store.slug);
  const codes = linkCodes(menu.products);
  const code = codigo.toLowerCase();
  const product = menu.products.find((p) => codes.get(p.id) === code || p.id === codigo);
  const q = to.searchParams;
  if (product) q.set("p", product.id);
  q.set("utm_source", "whatsapp");
  q.set("utm_medium", "link_produto");
  q.set("utm_campaign", product ? code : "link_quebrado");
  for (const [k, v] of req.nextUrl.searchParams) if (/^(utm_[a-z]+|fbclid|gclid|ttclid)$/.test(k)) q.set(k, v.slice(0, 100));
  return new Response(null, { status: 302, headers: { Location: to.pathname + to.search, "Cache-Control": "no-store" } });
}
