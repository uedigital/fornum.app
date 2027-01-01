import type { Metadata } from "next";
import Link from "next/link";
import { POSTS, longDate } from "@/content/blog";
import { SITE } from "@/lib/vendas";
import { BlogShell, CtaLink, JsonLd } from "./shell";

const TITLE = "Blog do Fornum: gestão e delivery para pizzarias";
const DESCRIPTION = "Contas prontas e guias para donos de pizzaria e restaurante: comissão, taxa de entrega, CMV, WhatsApp oficial e escolha do sistema.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${SITE}/blog` },
  openGraph: { type: "website", locale: "pt_BR", url: `${SITE}/blog`, siteName: "Fornum", title: TITLE, description: DESCRIPTION, images: [{ url: "/og-fornum.png", width: 1200, height: 630, alt: "Fornum: cardápio próprio e gestão do seu restaurante" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-fornum.png"] },
  robots: { index: true, follow: true },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Blog",
  "@id": `${SITE}/blog#blog`,
  url: `${SITE}/blog`,
  name: "Blog do Fornum",
  description: DESCRIPTION,
  inLanguage: "pt-BR",
  publisher: { "@type": "Organization", "@id": `${SITE}/#org`, name: "Ué Digital" },
  blogPost: POSTS.map((p) => ({ "@type": "BlogPosting", "@id": `${SITE}/blog/${p.slug}#artigo`, headline: p.title, url: `${SITE}/blog/${p.slug}`, datePublished: p.published, dateModified: p.updated })),
};

export default function BlogIndex() {
  return (
    <BlogShell>
      <JsonLd data={JSON_LD} />
      <div className="b-wrap">
        <div className="b-topo">
          <h1>Contas e guias para a sua pizzaria vender melhor</h1>
          <p className="b-lead">Quanto custa a comissão, como cobrar a entrega, como achar o CMV. Com os números abertos, para você refazer com os seus.</p>
        </div>
        <ul className="b-lista">
          {POSTS.map((p) => (
            <li key={p.slug}>
              <p className="b-cat">{p.category}</p>
              <h2><Link href={`/blog/${p.slug}`}>{p.title}</Link></h2>
              <p>{p.description}</p>
              <p className="b-data"><time dateTime={p.updated}>{longDate(p.updated)}</time>, {p.minutes} min de leitura</p>
            </li>
          ))}
        </ul>
        <section className="b-cta" aria-labelledby="b-cta-t">
          <h2 id="b-cta-t">Cardápio próprio com mensalidade fixa</h2>
          <p>Deixe seu WhatsApp e a gente mostra o Fornum com a realidade da sua loja.</p>
          <CtaLink>Quero o preço de lançamento</CtaLink>
        </section>
      </div>
    </BlogShell>
  );
}
