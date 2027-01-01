import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CHAMADAS } from "@/lib/chamadas";
import { SITE } from "@/lib/vendas";
import VendasPage from "../page";
import { AbrirEm } from "../vendas/atalhos";

// Links de divulgação (www.fornum.com.br/motoboy): a página principal, aberta na seção, com imagem e título próprios.

/** só os endereços de src/lib/chamadas.ts: qualquer outro responde 404 de verdade */
export const ensureStatic = "navigation";
export const generateStaticParams = () => CHAMADAS.map(({ slug }) => ({ chamada: slug }));

const achar = (slug: string) => CHAMADAS.find((c) => c.slug === slug);

export async function generateMetadata({ params }: PageProps<"/[chamada]">): Promise<Metadata> {
  const c = achar((await params).chamada);
  if (!c) return { title: "Página não encontrada", robots: { index: false } };
  const image = { url: `/og/${c.slug}.jpg`, width: 1200, height: 630, alt: c.frase };
  return {
    metadataBase: new URL(SITE),
    title: { absolute: c.titulo },
    description: c.descricao,
    // para o Google é a página principal; og:url fica no próprio link, senão o Facebook mostra a imagem da principal
    alternates: { canonical: `${SITE}/` },
    openGraph: { type: "website", locale: "pt_BR", url: `${SITE}/${c.slug}`, siteName: "Fornum", title: c.titulo, description: c.descricao, images: [image] },
    twitter: { card: "summary_large_image", title: c.titulo, description: c.descricao, images: [image.url] },
  };
}

export default async function ChamadaPage({ params }: PageProps<"/[chamada]">) {
  const c = achar((await params).chamada);
  if (!c) notFound();
  return <><VendasPage /><AbrirEm secao={c.secao} /></>;
}
