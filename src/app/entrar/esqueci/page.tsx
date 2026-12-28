"use client";

import { useActionState } from "react";
import Link from "next/link";
import { esqueci, type FormState } from "../actions";
import { AuthShell } from "../_ui/shell";
import { Turnstile } from "../_ui/turnstile";

export default function EsqueciPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(esqueci, {});
  return (
    <AuthShell title="Esqueci minha senha" lead="Mandamos um link para o seu e-mail. Ele vale por 1 hora e abre a tela para criar uma senha nova.">
      {state.ok ? (
        <div className="login-form">
          <p className="notice notice--ok" role="status"><span>{state.ok}</span></p>
          <Link href="/entrar" className="btn btn--ghost">Voltar para entrar</Link>
        </div>
      ) : (
        <form action={action} className="login-form" noValidate>
          <div className="field">
            <label htmlFor="email">E-mail da sua conta</label>
            <input id="email" name="email" type="email" className="input" autoComplete="username" defaultValue={state.email} required />
          </div>
          <Turnstile resetKey={state} />
          {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
          <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>
            {pending ? "Enviando…" : "Mandar o link"}
          </button>
          <div className="login-links">
            <Link href="/entrar">Voltar para entrar</Link>
          </div>
          <p className="field-hint">Entra com Google? Então a senha é a da sua conta Google: troque por lá.</p>
        </form>
      )}
    </AuthShell>
  );
}
