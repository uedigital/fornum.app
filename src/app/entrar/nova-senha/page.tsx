"use client";

import { useActionState } from "react";
import { PASSWORD_RULE } from "@/lib/password-rule";
import { novaSenha, type FormState } from "../actions";
import { AuthShell } from "../_ui/shell";
import { PasswordInput } from "../_ui/password-input";

export default function NovaSenhaPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(novaSenha, {});
  return (
    <AuthShell title="Crie uma senha nova" lead="Depois de salvar, as outras sessões abertas com a senha antiga são encerradas.">
      <form action={action} className="login-form" noValidate>
        <div className="field">
          <label htmlFor="senha">Senha nova</label>
          <PasswordInput id="senha" name="senha" autoComplete="new-password" describedBy="senha-regra" invalid={!!state.erro} />
          <small id="senha-regra" className="field-hint">{PASSWORD_RULE} Senhas que já vazaram na internet são recusadas.</small>
        </div>
        <div className="field">
          <label htmlFor="confirma">Repita a senha</label>
          <PasswordInput id="confirma" name="confirma" autoComplete="new-password" />
        </div>
        {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
        <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>
          {pending ? "Salvando…" : "Salvar senha nova"}
        </button>
      </form>
    </AuthShell>
  );
}
