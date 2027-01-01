import type { NextRequest } from "next/server";
import { getMenu, getStoreBySlug } from "@/lib/data";
import { publicSub } from "@/lib/data/flags";
import { menuUrl, storeBase } from "@/lib/store-url";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const brl = (c: number) => `${(c / 100).toFixed(2)} BRL`;

/**
 * Catálogo do cardápio em XML (formato de feed do Meta, aceito também pelo TikTok e pelo Google Merchant).
 * O Meta lê este endereço de tempos em tempos: preço, foto e "em falta" saem do cardápio salvo.
 * Só entram produtos com foto, porque o catálogo exige imagem.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ loja: string }> }) {
  const { loja } = await params;
  const store = await getStoreBySlug(loja);
  if (!store) return new Response("Loja não encontrada.", { status: 404 });
  const menu = await getMenu(store.slug);
  const sub = await publicSub(store.slug);
  const base = storeBase(sub, req.nextUrl.origin);
  const menuAt = menuUrl(store.slug, sub, req.nextUrl.origin);
  const cats = new Map(menu.categories.filter((c) => c.visible !== false).map((c) => [c.id, c.name]));
  const items = menu.products
    .filter((p) => p.imageUrl && (cats.has(p.categoryId)))
    .map((p) => {
      const link = new URL(menuAt);
      link.searchParams.set("p", p.id);
      link.searchParams.set("utm_source", "meta");
      link.searchParams.set("utm_medium", "catalogo");
      const promo = p.promoPriceCents !== null && p.promoPriceCents < p.priceCents;
      return `    <item>
      <g:id>${esc(p.id)}</g:id>
      <g:title>${esc(p.name)}</g:title>
      <g:description>${esc(p.description?.trim() || `${p.name} da ${store.name}`)}</g:description>
      <g:link>${esc(link.toString())}</g:link>
      <g:image_link>${esc(new URL(p.imageUrl!, base).toString())}</g:image_link>
      <g:availability>${p.available ? "in stock" : "out of stock"}</g:availability>
      <g:condition>new</g:condition>
      <g:price>${brl(p.priceCents)}</g:price>${promo ? `\n      <g:sale_price>${brl(p.promoPriceCents!)}</g:sale_price>` : ""}
      <g:brand>${esc(store.name)}</g:brand>
      <g:product_type>${esc(cats.get(p.categoryId) ?? "")}</g:product_type>
      <g:google_product_category>422</g:google_product_category>
    </item>`;
    });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${esc(store.name)}</title>
    <link>${esc(menuAt)}</link>
    <description>${esc(`Cardápio da ${store.name}`)}</description>
${items.join("\n")}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
