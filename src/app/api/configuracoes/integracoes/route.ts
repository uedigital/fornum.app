import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { setFlags, type BioLink, type MarketingSettings } from "@/lib/data/flags";
import { H_ROLE, isRole } from "@/lib/roles";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Integrações do cardápio (pixels, GTM, SEO, bio). Só o Administrador. */
export async function PUT(req: NextRequest) {
  const header = req.headers.get(H_ROLE);
  if ((isRole(header) ? header : "admin") !== "admin") return bad(403, "Só o Administrador mexe nas integrações.");
  const b = (await req.json().catch(() => null)) as Partial<MarketingSettings> | null;
  if (!b) return bad(400, "Dados inválidos.");
  const meta = txt(b.metaPixelId, 30).replace(/\s/g, "");
  const tiktok = txt(b.tiktokPixelId, 40).replace(/\s/g, "").toUpperCase();
  const gtm = txt(b.gtmId, 20).replace(/\s/g, "").toUpperCase();
  if (meta && !/^\d{10,20}$/.test(meta)) return bad(400, "O Pixel do Meta tem só números (de 10 a 20). Copie o ID do conjunto de dados no Gerenciador de Eventos.");
  if (tiktok && !/^[A-Z0-9]{15,30}$/.test(tiktok)) return bad(400, "O Pixel do TikTok tem letras e números, sem espaço. Copie o ID do pixel no Gerenciador de Eventos do TikTok.");
  if (gtm && !/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) return bad(400, "O código do Tag Manager começa com GTM- (ex.: GTM-ABC1234).");
  const links: BioLink[] = [];
  for (const l of Array.isArray(b.bioLinks) ? b.bioLinks.slice(0, 6) : []) {
    const label = txt(l?.label, 40);
    let url = txt(l?.url, 300);
    if (!label && !url) continue;
    if (!label || !url) return bad(400, "Cada link da bio precisa de nome e endereço.");
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { new URL(url); } catch { return bad(400, `Endereço inválido em "${label}".`); }
    links.push({ label, url });
  }
  const s: MarketingSettings = {
    metaPixelId: meta,
    tiktokPixelId: tiktok,
    gtmId: gtm,
    seoTitle: txt(b.seoTitle, 70),
    seoDescription: txt(b.seoDescription, 170),
    instagram: txt(b.instagram, 40).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, ""),
    bioLinks: links,
    metaTestCode: txt(b.metaTestCode, 30).replace(/\s/g, "").toUpperCase(),
    tiktokTestCode: txt(b.tiktokTestCode, 30).replace(/\s/g, "").toUpperCase(),
  };
  if (s.metaTestCode && !/^TEST[A-Z0-9]{2,26}$/.test(s.metaTestCode)) return bad(400, "O código de teste do Meta começa com TEST (ex.: TEST12345). Ele aparece em Eventos de teste.");
  if (s.tiktokTestCode && !/^TEST[A-Z0-9]{2,26}$/.test(s.tiktokTestCode)) return bad(400, "O código de teste do TikTok começa com TEST (ex.: TEST12345). Ele aparece em Test events.");
  if (s.instagram && !/^[a-zA-Z0-9._]{1,30}$/.test(s.instagram)) return bad(400, "O Instagram aceita só o @ (letras, números, ponto e sublinhado).");
  const store = await getCurrentStore();
  await setFlags(store.slug, { marketing: s });
  return Response.json({ ok: true, integracoes: s });
}
