"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { entrar, type LoginState } from "./actions";

export function LoginForm() {
  const volta = useSearchParams().get("volta") ?? "/loja/pedidos";
  const [state, action, pending] = useActionState<LoginState, FormData>(entrar, {});
  return (
    <form action={action} className="login-form" noValidate>
      <input type="hidden" name="volta" value={volta} />
      <div className="field">
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" className="input" autoComplete="username" defaultValue={state.email} required />
      </div>
      <div className="field">
        <label htmlFor="senha">Senha</label>
        <input id="senha" name="senha" type="password" className="input" autoComplete="current-password" required />
      </div>
      {state.erro && (
        <p className="notice notice--alert" role="alert">
          <span>{state.erro}</span>
        </p>
      )}
      <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
