"use client";

import { useActionState, useState } from "react";
import { PASSWORD_RULE } from "@/lib/password-rule";
import type { Role } from "@/lib/roles";
import { AuthShell } from "@/app/entrar/_ui/shell";
import { PasswordInput } from "@/app/entrar/_ui/password-input";
import { Turnstile } from "@/app/entrar/_ui/turnstile";
import { aceitarComSenha, type InviteState } from "../actions";

/**
 * Convite em etapas: 1 boas-vindas, 2 como entrar (Google ou senha),
 * 3 criar a senha; para Administrador, depois vem a verificação em 2 etapas.
 */
export function InviteWizard(p: { token: string; email: string; role: Role; roleLabel: string; roleHelp: string; storeName: string; erro?: string; google: React.ReactNode }) {
  const [step, setStep] = useState(p.erro ? 2 : 1);
  const [state, action, pending] = useActionState<InviteState, FormData>(aceitarComSenha, {});
  const total = p.role === "admin" ? 4 : 3;
  const label = (n: number) => `Etapa ${n} de ${total}`;

  if (step === 1) {
    return (
      <AuthShell step={label(1)} title={`Você foi convidado para a ${p.storeName}`} lead={`O convite é para ${p.email}.`}>
        <div className="role-card">
          <strong>Nível: {p.roleLabel}</strong>
          <span className="muted">{p.roleHelp}</span>
        </div>
        <button type="button" className="btn btn--primary" style={{ minHeight: 44 }} onClick={() => setStep(2)}>Aceitar e continuar</button>
      </AuthShell>
    );
  }
  if (step === 2) {
    return (
      <AuthShell step={label(2)} title="Como você quer entrar?" lead={p.google ? "Com o Google é mais rápido e você não precisa decorar senha. Use a conta do e-mail do convite." : "Crie uma senha para a sua conta."}>
        {p.erro && <p className="notice notice--alert" role="alert"><span>{p.erro}</span></p>}
        {p.google}
        {p.google && <p className="login-or">ou</p>}
        <button type="button" className="btn btn-line" onClick={() => setStep(3)}>Criar uma senha</button>
        <button type="button" className="link-btn" onClick={() => setStep(1)}>Voltar</button>
      </AuthShell>
    );
  }
  return (
    <AuthShell step={label(3)} title="Crie sua senha" lead={`Sua conta vai ser ${p.email}.`}>
      <form action={action} className="login-form" noValidate>
        <input type="hidden" name="token" value={p.token} />
        <div className="field">
          <label htmlFor="nome">Seu nome</label>
          <input id="nome" name="nome" className="input" autoComplete="name" defaultValue={state.nome} required />
        </div>
        <input type="email" name="email" value={p.email} autoComplete="username" readOnly hidden />
        <div className="field">
          <label htmlFor="senha">Senha</label>
          <PasswordInput id="senha" name="senha" autoComplete="new-password" describedBy="senha-regra" invalid={!!state.erro} />
          <small id="senha-regra" className="field-hint">{PASSWORD_RULE} Senhas que já vazaram na internet são recusadas.</small>
        </div>
        <div className="field">
          <label htmlFor="confirma">Repita a senha</label>
          <PasswordInput id="confirma" name="confirma" autoComplete="new-password" />
        </div>
        <Turnstile resetKey={state} />
        {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
        <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>
          {pending ? "Criando a conta…" : p.role === "admin" ? "Criar conta e seguir" : "Criar conta e entrar"}
        </button>
        <button type="button" className="link-btn" onClick={() => setStep(2)}>Voltar</button>
      </form>
    </AuthShell>
  );
}
