"use client";

import { sair } from "@/app/entrar/actions";
import { useDismiss } from "./use-dismiss";

/** Botão redondo com a inicial: abre o e-mail, o nível e o Sair. */
export function AccountMenu({ email, level }: { email: string; level: string }) {
  const { open, setOpen, box, trigger } = useDismiss();
  return (
    <div className="account-menu" ref={box}>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-label={`Sua conta: ${email}`}
        aria-expanded={open}
        aria-controls="account-panel"
        onClick={() => setOpen(!open)}
      >
        {email.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div id="account-panel" className="sl-panel account-panel" role="dialog" aria-label="Sua conta">
          <div className="account-who">
            <strong>{email}</strong>
            <span>{level}</span>
          </div>
          <form action={sair}>
            <button type="submit" className="btn btn--sm">Sair</button>
          </form>
        </div>
      )}
    </div>
  );
}
