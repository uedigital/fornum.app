"use client";

import { useActionState, useState } from "react";
import { REASONS, METHOD_LABEL, type CashKind } from "@/lib/data/cash-labels";
import { lancar, type CashForm } from "./actions";

export function CashEntryForm() {
  const [state, action, pending] = useActionState<CashForm, FormData>(lancar, {});
  const [kind, setKind] = useState<CashKind>("entrada");
  return (
    <form action={action} className="panel cash-form" aria-labelledby="lancar">
      <h2 id="lancar">Lançar no caixa</h2>
      <input type="hidden" name="kind" value={kind} />
      <div className="seg" role="group" aria-label="Tipo">
        {(["entrada", "saida"] as const).map((k) => (
          <button key={k} type="button" className={`btn${kind === k ? " is-on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {k === "entrada" ? "Entrada" : "Saída"}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Motivo</span>
        <select className="input" name="reason" key={kind} defaultValue={REASONS[kind][0]}>
          {REASONS[kind].map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <div className="cash-form-row">
        <label className="field">
          <span>Valor</span>
          <input className="input" name="valor" inputMode="decimal" placeholder="0,00" required key={String(state.ok)} />
        </label>
        <label className="field">
          <span>Forma</span>
          <select className="input" name="method" defaultValue="dinheiro">
            {(Object.keys(METHOD_LABEL) as (keyof typeof METHOD_LABEL)[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Descrição</span>
        <input className="input" name="description" maxLength={140} placeholder="Ex.: gás, troco para o Felipe" key={String(state.ok)} />
      </label>
      {state.erro && <p className="notice notice--alert" role="alert">{state.erro}</p>}
      {state.ok && <p className="notice notice--ok" role="status">{state.ok}</p>}
      <button className="btn btn--primary" disabled={pending}>{pending ? "Lançando…" : "Lançar"}</button>
    </form>
  );
}
