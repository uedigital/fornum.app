import type { NextRequest } from "next/server";
import { getStoreBySlug, storeOfSub } from "@/lib/data";
import { POSTS, blogUpdated } from "@/content/blog";
import { publicSub } from "@/lib/data/flags";
import { menuUrl } from "@/lib/store-url";
import { SITE } from "@/lib/vendas";

/**
 * Sitemap por endereço. No subdomínio da loja: o cardápio (a página da bio é noindex e fica de fora).
 * No domínio principal: a página do Fornum, os documentos e o blog.
 */
export async function GET(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const origin = `${req.headers.get("x-forwarded-proto") ?? "https"}://${req.headers.get("host")}`;
  const base = (process.env.FORNUM_DOMAIN ?? "").toLowerCase();
  const sub = base && host.endsWith(`.${base}`) ? host.slice(0, -(base.length + 1)) : null;
  const urls: string[] = [];
  const lastmod = new Map<string, string>();
  if (sub && sub !== "www") {
    const store = await getStoreBySlug(await storeOfSub(sub));
    if (store) urls.push(menuUrl(store.slug, await publicSub(store.slug), origin));
  } else {
    // endereços de produção apontam para o canônico
    const main = /(^|\.)fornum\.com\.br$|^fornum\.vercel\.app$/.test(host) ? SITE : origin;
    urls.push(`${main}/`, `${main}/privacidade`, `${main}/termos`, `${main}/blog`);
    lastmod.set(`${main}/blog`, blogUpdated());
    for (const p of POSTS) {
      urls.push(`${main}/blog/${p.slug}`);
      lastmod.set(`${main}/blog/${p.slug}`, p.updated);
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
