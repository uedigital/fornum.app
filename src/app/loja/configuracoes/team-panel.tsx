"use client";

import { useActionState, useState, useTransition } from "react";
import { ROLE_HELP, ROLE_LABEL, type Role } from "@/lib/roles";
import type { Member } from "@/lib/team";
import { convidar, mudarNivel, remover, type InviteResult } from "./team-actions";

const ROLES: Role[] = ["admin", "gerente", "cozinha"];

const inviteText = (r: InviteResult, store: string) =>
  `Oi! Você foi convidado para a equipe da ${store} no Fornum, como ${ROLE_LABEL[r.role!]}. Crie seu acesso por este link (vale 7 dias): ${r.link}`;

export function TeamPanel({ members, meId, storeName }: { members: Member[]; meId: string | null; storeName: string }) {
  const [state, action, pending] = useActionState<InviteResult, FormData>(convidar, {});
  const [copied, setCopied] = useState(false);
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  const run = (fn: () => Promise<string | null>) => start(async () => setRowErr(await fn()));

  return (
    <div className="team">
      <form action={action} className="team-invite" noValidate>
        <div className="field">
          <label htmlFor="inv-email">E-mail da pessoa</label>
          <input id="inv-email" name="email" type="email" className="input" placeholder="nome@gmail.com" required />
        </div>
        <div className="field">
          <label htmlFor="inv-nivel">Nível</label>
          <select id="inv-nivel" name="nivel" className="input" defaultValue="gerente">
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <button type="submit" className="btn btn--primary" disabled={pending}>{pending ? "Gerando…" : "Gerar convite"}</button>
      </form>
      <ul className="role-help">
        {ROLES.map((r) => <li key={r}><strong>{ROLE_LABEL[r]}:</strong> {ROLE_HELP[r]}</li>)}
      </ul>
      {state.erro && <p className="notice notice--alert" role="alert"><span>{state.erro}</span></p>}
      {state.link && (
        <div className="notice notice--ok invite-link" role="status">
          <span>
            Convite para <strong>{state.email}</strong> como {ROLE_LABEL[state.role!]}. {state.emailed ? "Enviamos o link por e-mail (peça para conferir o spam). Se preferir, mande também pelo WhatsApp." : "O envio por e-mail ainda não está ligado: mande o link pelo WhatsApp."} Ele vale 7 dias e funciona uma vez.
          </span>
          <input className="input" readOnly value={state.link} aria-label="Link do convite" onFocus={(e) => e.currentTarget.select()} />
          <div className="invite-actions">
            <button
              type="button"
              className="btn btn--sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(state.link!);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? "Copiado" : "Copiar link"}
            </button>
            <a className="btn btn--sm" href={`https://wa.me/?text=${encodeURIComponent(inviteText(state, storeName))}`} target="_blank" rel="noreferrer">
              Mandar no WhatsApp
            </a>
          </div>
        </div>
      )}

      {rowErr && <p className="notice notice--alert" role="alert"><span>{rowErr}</span></p>}
      <div className="table-wrap">
        <table className="table team-table">
          <thead>
            <tr><th>Pessoa</th><th>Nível</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr>
          </thead>
          <tbody>
            {members.length === 0 && <tr><td colSpan={4} className="muted">Ninguém na equipe ainda.</td></tr>}
            {members.map((m) => {
              const me = m.userId !== null && m.userId === meId;
              return (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name ?? m.email}</strong>
                    {m.name && <small className="cell-sub">{m.email}</small>}
                    {me && <small className="cell-sub">Você</small>}
                  </td>
                  <td>
                    {me ? (
                      ROLE_LABEL[m.role]
                    ) : (
                      <select className="input" aria-label={`Nível de ${m.email}`} value={m.role} disabled={busy} onChange={(e) => run(() => mudarNivel(m.id, e.target.value))}>
                        {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    )}
                  </td>
                  <td>
                    {m.status === "ativo" ? (
                      <span className="tag tag--ok">Ativo</span>
                    ) : (
                      <span className="tag tag--muted" title={m.inviteExpiresAt ? `Vence em ${new Date(m.inviteExpiresAt).toLocaleDateString("pt-BR")}` : undefined}>Convite enviado</span>
                    )}
                  </td>
                  <td className="r">
                    {!me && confirming !== m.id && (
                      <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={() => setConfirming(m.id)}>
                        {m.status === "ativo" ? "Tirar acesso" : "Cancelar convite"}
                      </button>
                    )}
                    {!me && confirming === m.id && (
                      <span className="confirm-row" role="group" aria-label={`Confirmar para ${m.email}`}>
                        <span className="muted">{m.status === "ativo" ? "Sai do painel na hora." : "O link para de valer."}</span>
                        <button type="button" className="btn btn--sm btn--danger" disabled={busy} onClick={() => { setConfirming(null); run(() => remover(m.id)); }}>
                          Confirmar
                        </button>
                        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setConfirming(null)}>Não</button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
