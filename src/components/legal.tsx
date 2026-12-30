import Link from "next/link";
import { FornumSymbol, Wordmark } from "@/components/brand";

export const LEGAL_UPDATED = "30 de dezembro de 2026";
export const LEGAL_CONTACT = "contato@uedigital.com.br";

/** Moldura das páginas de política e termos: texto corrido, largura de leitura. */
export function LegalPage({ title, updated = LEGAL_UPDATED, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <main className="legal">
      <header className="legal-head">
        <span className="brand" aria-label="Fornum">
          <FornumSymbol size={26} />
          <Wordmark size={18} />
        </span>
        <nav aria-label="Documentos">
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </header>
      <article className="legal-body">
        <h1>{title}</h1>
        <p className="legal-date">Atualizado em {updated}.</p>
        {children}
      </article>
    </main>
  );
}
