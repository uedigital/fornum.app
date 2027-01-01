import { FornumSymbol, Wordmark } from "@/components/brand";
import "../entrar.css";

/** Moldura das telas de entrada, convite e senha. */
export function AuthShell({ title, lead, step, leadExtra, children }: { title: string; lead?: React.ReactNode; step?: string; /** texto que só apresenta: some em tela muito baixa */ leadExtra?: boolean; children: React.ReactNode }) {
  return (
    <main className="login">
      <div className="login-card">
        <span className="brand">
          <FornumSymbol size={30} />
          <Wordmark size={22} />
        </span>
        <p className="login-tagline">Sistema de gestão para restaurantes</p>
        <div className="login-head">
          {step && <p className="login-step">{step}</p>}
          <h1>{title}</h1>
          {lead && <p className={leadExtra ? "muted login-lead--extra" : "muted"}>{lead}</p>}
        </div>
        {children}
        <nav className="login-legal" aria-label="Documentos">
          <a href="/privacidade">Privacidade</a>
          <a href="/termos">Termos de uso</a>
        </nav>
      </div>
    </main>
  );
}
