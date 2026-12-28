"use client";

import { useActionState, useState } from "react";
import { money, parseCents } from "@/lib/money";
import { abrir, fechar, type CashForm } from "./actions";

export function OpenCash() {
  const [state, action, pending] = useActionState<CashForm, FormData>(abrir, {});
  return (
    <form action={action} className="panel cash-form" aria-labelledby="abrir">
      <h2 id="abrir">Abrir o caixa</h2>
      <p className="muted">Conte o troco que está na gaveta antes do primeiro pedido. As vendas e os lançamentos passam a contar a partir de agora.</p>
      <label className="field">
        <span>Troco inicial na gaveta</span>
        <input className="input" name="troco" inputMode="decimal" placeholder="0,00" required />
      </label>
      {state.erro && <p className="notice notice--alert" role="alert">{state.erro}</p>}
      <button className="btn btn--primary" disabled={pending}>{pending ? "Abrindo…" : "Abrir caixa"}</button>
    </form>
  );
}

/** Fechamento: a pessoa conta a gaveta e vê na hora se sobrou ou faltou. */
export function CloseCash({ expectedCents, withCouriersCents }: { expectedCents: number; withCouriersCents: number }) {
  const [state, action, pending] = useActionState<CashForm, FormData>(fechar, {});
  const [typed, setTyped] = useState("");
  const counted = typed.trim() ? parseCents(typed) : null;
  const diff = counted === null ? null : counted - expectedCents;
  return (
    <form action={action} className="panel cash-form" aria-labelledby="fechar">
      <h2 id="fechar">Fechar o caixa</h2>
      <p className="muted">Conte as notas e moedas da gaveta. Deveria ter <strong>{money(expectedCents)}</strong>.</p>
      {withCouriersCents > 0 && (
        <p className="notice notice--alert">Ainda há {money(withCouriersCents)} de entregas em dinheiro com os motoboys. Faça o acerto em Motoboys antes de fechar, para esse dinheiro voltar para a gaveta.</p>
      )}
      <input type="hidden" name="esperado" value={expectedCents} />
      <label className="field">
        <span>Contado na gaveta</span>
        <input className="input" name="contado" inputMode="decimal" placeholder="0,00" required value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      {diff !== null && (
        <p className={`cash-diff ${diff === 0 ? "is-ok" : "is-off"}`} aria-live="polite">
          {diff === 0 ? "Bateu certinho." : `${diff > 0 ? "Sobra" : "Falta"} de ${money(Math.abs(diff))}.`}
        </p>
      )}
      <label className="field">
        <span>Observação{diff ? " (obrigatória quando não bate)" : ""}</span>
        <textarea className="input" name="obs" rows={2} maxLength={300} required={!!diff} placeholder="Ex.: troco dado a mais na entrega do Felipe" />
      </label>
      {state.erro && <p className="notice notice--alert" role="alert">{state.erro}</p>}
      <button className="btn btn--primary" disabled={pending}>{pending ? "Fechando…" : "Fechar caixa"}</button>
    </form>
  );
}
