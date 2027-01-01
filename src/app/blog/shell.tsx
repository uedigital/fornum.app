import Link from "next/link";
import { LeadForm } from "@/app/vendas/lead-form";
import { FornumSymbol, Wordmark } from "@/components/brand";
import { MarketingTags } from "@/components/marketing-tags";
import { VENDAS_SLUG } from "@/lib/vendas";
import "@/app/vendas/vendas.css";
import "./blog.css";

const PIXELS = {
  metaPixelId: process.env.NEXT_PUBLIC_VENDAS_META_PIXEL ?? "",
  tiktokPixelId: process.env.NEXT_PUBLIC_VENDAS_TIKTOK_PIXEL ?? "",
  gtmId: process.env.NEXT_PUBLIC_VENDAS_GTM ?? "",
};

export const FORM_ID = "assinar";

/** Botão que leva ao formulário: no celular abre em tela cheia, no computador põe o cursor no nome. */
export function CtaLink({ children }: { children: React.ReactNode }) {
  return <a className="v-btn" href={`#${FORM_ID}`} data-abrir="">{children}</a>;
}

/** Moldura do blog: cabeçalho, conteúdo, formulário de interesse sempre ao lado e rodapé. */
export function BlogShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="vendas blog">
      <noscript><style>{`@media(max-width:1023px){.v-aside{display:block!important}.v-close{display:none}}`}</style></noscript>
      <header className="v-header b-head">
        <Link className="v-logo" href="/" prefetch={false} aria-label="Fornum, página inicial">
          <FornumSymbol size={34} />
          <Wordmark size={27} />
        </Link>
        <nav aria-label="Principal">
          <Link href="/blog" prefetch={false}>Blog</Link>
          <Link href="/#s-preco" prefetch={false}>Preços</Link>
          <Link className="v-enter" href="/entrar" prefetch={false}>Entrar</Link>
        </nav>
      </header>
      <div className="v-body">
        <main className="v-content b-main">{children}</main>
        <LeadForm id={FORM_ID} />
      </div>
      <footer className="b-foot">
        <p>Fornum, um produto Ué Digital. <a href="mailto:contato@uedigital.com.br">contato@uedigital.com.br</a></p>
        <nav aria-label="Rodapé">
          <Link href="/" prefetch={false}>Página inicial</Link>
          <Link href="/blog" prefetch={false}>Blog</Link>
          <Link href="/privacidade" prefetch={false}>Privacidade</Link>
          <Link href="/termos" prefetch={false}>Termos de uso</Link>
        </nav>
      </footer>
      {(PIXELS.metaPixelId || PIXELS.tiktokPixelId || PIXELS.gtmId) && (
        <MarketingTags slug={VENDAS_SLUG} storeName="Fornum" {...PIXELS} bannerText="O Fornum usa cookies para saber quais anúncios e links trazem contatos. O site funciona igual se você rejeitar." />
      )}
    </div>
  );
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
