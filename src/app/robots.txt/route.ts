import type { NextRequest } from "next/server";

/** robots.txt por endereço: o painel e as APIs ficam de fora; cardápio, CSS e JS liberados. */
export function GET(req: NextRequest) {
  const origin = `${req.headers.get("x-forwarded-proto") ?? "https"}://${req.headers.get("host")}`;
  const body = `User-agent: *
Allow: /
Disallow: /loja
Disallow: /cozinha
Disallow: /api/
Disallow: /entrar
Disallow: /convite
Disallow: /m/

Sitemap: ${origin}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
