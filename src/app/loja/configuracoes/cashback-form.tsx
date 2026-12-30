"use client";

import { useState } from "react";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import { invalidCashback, type CashbackSettings } from "@/lib/loyalty";

export function CashbackForm({ initial }: { initial: CashbackSettings }) {
  const [s, setS] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const set = (patch: Partial<CashbackSettings>) => { setS((v) => ({ ...v, ...patch })); setOk(false); };
  const problem = invalidCashback(s);
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  return (
    <form
      className="loy"
      onSubmit={async (e) => {
        e.preventDefault();
        if (problem) return;
        setBusy(true);
        setErro(null);
        try {
          const res = await fetch("/api/configuracoes/fidelizacao", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cashback: s }) });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).erro ?? "Não deu para salvar.");
          setSaved(s);
          setOk(true);
        } catch (err) {
          setErro(err instanceof Error ? err.message : "Não deu para salvar.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <button type="button" role="switch" aria-checked={s.enabled} className="switch loy-start" onClick={() => set({ enabled: !s.enabled })}>
        <span className="switch-track"><span className="switch-knob" /></span>
        {s.enabled ? "Cashback ligado" : "Cashback desligado"}
      </button>
      <div className="loy-grid">
        <label className="field">
          <span>Percentual de volta</span>
          <select className="input" value={s.pct} onChange={(e) => set({ pct: Number(e.target.value) })}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}%</option>)}
          </select>
        </label>
        <label className="field">
          <span>Validade do crédito (dias)</span>
          <input className="input num" type="number" min={1} max={365} value={s.days || ""} onChange={(e) => set({ days: Math.trunc(Number(e.target.value)) })} />
        </label>
        <MoneyField label="Pedido mínimo para usar" cents={s.minOrderCents} onChange={(c) => set({ minOrderCents: c })} />
      </div>
      <label className="check">
        <input type="checkbox" checked disabled />
        <span>Vale só nos pedidos do Fornum<small>Sempre assim: pedido do iFood nunca gera nem usa cashback. Balcão também não gera.</small></span>
      </label>
      <p className="muted loy-help">
        Em um pedido com {money(10000)} em itens, o cliente ganha {money(s.pct * 100)}. O crédito entra quando o pedido do cardápio ou do telefone é finalizado,
        sobre os itens pagos (sem a entrega e sem o cashback usado), e é estornado se o pedido for cancelado. Desligar para de gerar crédito novo;
        o saldo que o cliente já tem continua valendo até vencer.
      </p>
      {(problem || erro) && <p className="field-error" role="alert">{problem ?? erro}</p>}
      <div className="settings-save">
        <button type="submit" className="btn btn--primary" disabled={busy || !!problem || !dirty}>Salvar cashback</button>
        {ok && !dirty && <span className="muted" role="status">Salvo.</span>}
      </div>
    </form>
  );
}
