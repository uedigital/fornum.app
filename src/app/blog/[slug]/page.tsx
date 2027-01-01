import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPost, longDate, POSTS } from "@/content/blog";
import { SITE } from "@/lib/vendas";
import { BlogShell, CtaLink, JsonLd } from "../shell";

/** página toda estática: endereço que não existe responde 404 de verdade, e não 200 */
export const ensureStatic = "navigation";
export const generateStaticParams = () => POSTS.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const p = getPost((await params).slug);
  if (!p) return { title: "Artigo não encontrado", robots: { index: false } };
  const url = `${SITE}/blog/${p.slug}`;
  const image = { url: `${url}/capa.png`, width: 1200, height: 630, alt: p.title };
  return {
    metadataBase: new URL(SITE),
    title: { absolute: p.seoTitle },
    description: p.description,
    alternates: { canonical: url },
    openGraph: { type: "article", locale: "pt_BR", url, siteName: "Fornum", title: p.title, description: p.description, publishedTime: p.published, modifiedTime: p.updated, section: p.category, images: [image] },
    twitter: { card: "summary_large_image", title: p.title, description: p.description, images: [image.url] },
    robots: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" },
  };
}

export default async function Artigo({ params }: PageProps<"/blog/[slug]">) {
  const p = getPost((await params).slug);
  if (!p) notFound();
  const url = `${SITE}/blog/${p.slug}`;
  const org = { "@type": "Organization", "@id": `${SITE}/#org`, name: "Ué Digital", url: "https://www.uedigital.com.br/" };
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#artigo`,
        mainEntityOfPage: url,
        headline: p.title,
        description: p.description,
        abstract: p.answer,
        image: `${url}/capa.png`,
        datePublished: p.published,
        dateModified: p.updated,
        articleSection: p.category,
        inLanguage: "pt-BR",
        author: org,
        publisher: org,
        isPartOf: { "@id": `${SITE}/blog#blog` },
        citation: p.sources.map((s) => s.url),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [["Fornum", `${SITE}/`], ["Blog", `${SITE}/blog`], [p.title, url]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
      },
    ],
  };
  const middle = Math.ceil(p.sections.length / 2);
  const related = p.related.map(getPost).filter((r) => r !== undefined);
  return (
    <BlogShell>
      <JsonLd data={jsonLd} />
      <article className="b-wrap b-artigo">
        <header className="b-topo">
          <nav className="b-trilha" aria-label="Você está em">
            <ol>
              <li><Link href="/" prefetch={false}>Fornum</Link></li>
              <li><Link href="/blog" prefetch={false}>Blog</Link></li>
              <li aria-current="page">{p.category}</li>
            </ol>
          </nav>
          <h1>{p.title}</h1>
          <p className="b-data">Pela equipe do Fornum (Ué Digital). Atualizado em <time dateTime={p.updated}>{longDate(p.updated)}</time>. {p.minutes} min de leitura.</p>
          <p className="b-resposta">{p.answer}</p>
          <CtaLink>Quero o preço de lançamento</CtaLink>
        </header>

        <nav className="b-indice" aria-labelledby="b-indice-t">
          <h2 id="b-indice-t">Neste artigo</h2>
          <ol>
            {p.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}
            <li><a href="#perguntas">Perguntas frequentes</a></li>
          </ol>
        </nav>

        {p.sections.map((s, i) => (
          <div key={s.id} className="b-bloco">
            <section aria-labelledby={s.id}>
              <h2 id={s.id}>{s.title}</h2>
              {s.body}
            </section>
            {i === middle - 1 && (
              <aside className="b-cta" aria-label="Conheça o Fornum">
                <p className="b-cta-t">{p.cta.title}</p>
                <p>{p.cta.text}</p>
                <CtaLink>Quero o preço de lançamento</CtaLink>
              </aside>
            )}
          </div>
        ))}

        <section aria-labelledby="perguntas">
          <h2 id="perguntas">Perguntas frequentes</h2>
          {p.faq.map(([q, a]) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
        </section>

        {p.sources.length > 0 && (
          <section className="b-fontes" aria-labelledby="fontes">
            <h2 id="fontes">Fontes</h2>
            <ul>{p.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}</ul>
          </section>
        )}

        <section aria-labelledby="leia">
          <h2 id="leia">Continue lendo</h2>
          <ul>{related.map((r) => <li key={r.slug}><Link href={`/blog/${r.slug}`}>{r.title}</Link></li>)}</ul>
        </section>
      </article>
    </BlogShell>
  );
}
