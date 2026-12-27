"use client";

import { useActionState, useEffect, useState } from "react";
import { sair } from "../actions";
import { confirmarCodigo, iniciarCadastro, type CodeState, type Enroll } from "./actions";

function CodeField() {
  return (
    <div className="field">
      <label htmlFor="codigo">Código de 6 números</label>
      <input id="codigo" name="codigo" className="input code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus />
    </div>
  );
}

export function CodeForm({ volta }: { volta: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(confirmarCodigo, {});
  return (
    <>
      <form action={action} className="login-form" noValidate>
        <input type="hidden" name="volta" value={volta} />
        <CodeField />
        {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
        <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>{pending ? "Conferindo…" : "Confirmar"}</button>
      </form>
      <form action={sair}>
        <button type="submit" className="btn btn--ghost" style={{ width: "100%" }}>Perdi o celular: sair</button>
      </form>
      <p className="field-hint">Sem o celular, outro Administrador ou o suporte do Fornum remove o app autenticador antigo no Supabase, e você cadastra de novo.</p>
    </>
  );
}

export function EnrollForm({ volta }: { volta: string }) {
  const [enroll, setEnroll] = useState<Enroll | null>(null);
  const [state, action, pending] = useActionState<CodeState, FormData>(confirmarCodigo, {});
  useEffect(() => {
    let alive = true;
    iniciarCadastro().then((r) => alive && setEnroll(r));
    return () => {
      alive = false;
    };
  }, []);

  if (!enroll) return <p className="muted" role="status">Gerando o QR code…</p>;
  if (enroll.erro) return <p className="notice notice--alert" role="alert"><span>{enroll.erro}</span></p>;
  return (
    <form action={action} className="login-form" noValidate>
      <input type="hidden" name="factorId" value={enroll.factorId} />
      <input type="hidden" name="volta" value={volta} />
      <ol className="steps-list">
        <li>Instale o <strong>Google Authenticator</strong> no celular (ou outro app autenticador).</li>
        <li>No app, toque em adicionar e leia o QR code abaixo.</li>
        <li>Digite o código de 6 números que aparecer.</li>
      </ol>
      {/* o QR vem do Supabase como SVG em data URI */}
      <div className="totp-qr">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={enroll.qr} alt="QR code para cadastrar o Fornum no app autenticador" />
      </div>
      <p className="field-hint">
        Não consegue ler? Digite esta chave no app: <span className="totp-secret">{enroll.secret}</span>
      </p>
      <CodeField />
      {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
      <button type="submit" className="btn btn--primary" disabled={pending} aria-busy={pending}>{pending ? "Conferindo…" : "Ativar e entrar"}</button>
    </form>
  );
}
