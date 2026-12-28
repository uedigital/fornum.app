"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { entrar, type FormState } from "./actions";
import { PasswordInput } from "./_ui/password-input";
import { Turnstile } from "./_ui/turnstile";

const ERROS: Record<string, string> = {
  sem_convite: "Essa conta Google não faz parte da equipe. Peça um convite ao Administrador.",
  google: "Não foi possível entrar com o Google. Tente de novo.",
  link: "O link venceu ou já foi usado. Peça um novo.",
  indisponivel: "O login ainda não está configurado nesta loja.",
};

export function LoginForm() {
  const sp = useSearchParams();
  const volta = sp.get("volta") ?? "";
  const vindo = ERROS[sp.get("erro") ?? ""];
  const [state, action, pending] = useActionState<FormState, FormData>(entrar, {});
  const erro = state.erro ?? vindo;
  return (
    <form action={action} className="login-form" noValidate>
      <input type="hidden" name="volta" value={volta} />
      <div className="field">
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" className="input" autoComplete="username" defaultValue={state.email} required />
      </div>
      <div className="field">
        <label htmlFor="senha">Senha</label>
        <PasswordInput id="senha" name="senha" autoComplete="current-password" />
      </div>
      <Turnstile resetKey={state} />
      {erro && (
        <p className="notice notice--alert" role="alert">
          <span>{erro}</span>
        </p>
      )}
      <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <div className="login-links">
        <Link href="/entrar/esqueci">Esqueci minha senha</Link>
      </div>
    </form>
  );
}
