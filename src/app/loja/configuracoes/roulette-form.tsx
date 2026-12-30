"use client";

import { useState } from "react";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import { averageCost, invalidRoulette, invalidSlices, prizeLabel, splitEven, WEEKDAYS, WHEELS, type PrizeKind, type RouletteSettings, type Slice, type WheelId } from "@/lib/loyalty";

interface Props { initial: RouletteSettings; categories: { id: string; name: string }[]; onlinePay: boolean }

export function RouletteForm({ initial, categories, onlinePay }: Props) {
  const [s, setS] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [tab, setTab] = useState<WheelId>("novo");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [test, setTest] = useState<string | null>(null);
  const set = (patch: Partial<RouletteSettings>) => { setS((v) => ({ ...v, ...patch })); setOk(false); };
  const wheel = s.wheels[tab];
  const setWheel = (patch: Partial<typeof wheel>) => set({ wheels: { ...s.wheels, [tab]: { ...wheel, ...patch } } });
  const setSlice = (id: string, patch: Partial<Slice>) => setWheel({ slices: wheel.slices.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const problem = invalidRoulette(s);
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const sum = wheel.slices.reduce((t, x) => t + (x.chance || 0), 0);
  const int = (v: string) => Math.trunc(Number(v)) || 0;

  const spin = async () => {
    setTest(null);
    const res = await fetch("/api/configuracoes/fidelizacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slices: wheel.slices }) });
    const r = await res.json().catch(() => ({}));
    setTest(res.ok ? `Caiu na fatia ${r.index + 1}: ${r.label}. Foi só um teste, nenhum prêmio foi criado.` : r.erro ?? "Não deu para testar.");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) return;
    setBusy(true);
    setErro(null);
    try {
      const res = await fetch("/api/configuracoes/fidelizacao", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roulette: s }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).erro ?? "Não deu para salvar.");
      setSaved(s);
      setOk(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não deu para salvar.");
    } finally {
      setBusy(false);
    }
  };

  const check = (key: "autoOpen" | "spinAgain" | "notOnPromo" | "pixOnly" | "showOnCounter" | "showChances" | "importedCountAsCustomer" | "withCashback", label: string, help: string, disabled = false) => (
    <label className="check">
      <input type="checkbox" checked={s[key]} disabled={disabled} onChange={(e) => set({ [key]: e.target.checked })} />
      <span>{label}<small>{help}</small></span>
    </label>
  );

  return (
    <form className="loy" onSubmit={save}>
      <p className="loy-notice">Promoções com prêmio por sorte podem exigir autorização da Secretaria de Prêmios e Apostas (Lei 5.768/1971). Confirme com seu contador ou advogado antes de ligar.</p>
      <button type="button" role="switch" aria-checked={s.enabled} className="switch loy-start" onClick={() => set({ enabled: !s.enabled })}>
        <span className="switch-track"><span className="switch-knob" /></span>
        {s.enabled ? "Roleta ligada" : "Roleta desligada"}
      </button>

      <h3>Fatias</h3>
      <div className="loy-tabs" role="group" aria-label="Qual roleta">
        {WHEELS.map((w) => (
          <button key={w.id} type="button" className="btn" aria-pressed={tab === w.id} onClick={() => { setTab(w.id); setTest(null); }}>{w.label}</button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={wheel.enabled} onChange={(e) => setWheel({ enabled: e.target.checked })} />
        <span>Roleta &quot;{WHEELS.find((w) => w.id === tab)!.label}&quot; ligada<small>{tab === "novo" ? "Para quem nunca pediu pelo cardápio do Fornum." : "Para quem já pediu."}</small></span>
      </label>
      <ol className="loy-slices">
        {wheel.slices.map((x, i) => (
          <li key={`${tab}-${x.id}`}>
            <div className="loy-slice-head">
              <strong>Fatia {i + 1}: {prizeLabel(x)}</strong>
              <button type="button" className="btn btn--small" disabled={wheel.slices.length <= 3} onClick={() => setWheel({ slices: wheel.slices.filter((y) => y.id !== x.id) })} aria-label={`Tirar a fatia ${i + 1}`}>Tirar</button>
            </div>
            <div className="loy-slice">
              <label className="field">
                <span>Prêmio</span>
                <select className="input" value={x.kind} onChange={(e) => { const kind = e.target.value as PrizeKind; setSlice(x.id, { kind, value: kind === "frete" ? 0 : kind === "pct" ? 5 : 500 }); }}>
                  <option value="frete">Entrega grátis</option>
                  <option value="pct">% de desconto</option>
                  <option value="valor">R$ de desconto</option>
                </select>
              </label>
              {x.kind === "pct" && (
                <label className="field">
                  <span>Desconto</span>
                  <select className="input" value={x.value} onChange={(e) => setSlice(x.id, { value: Number(e.target.value) })}>
                    {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}%</option>)}
                  </select>
                </label>
              )}
              {x.kind === "valor" && <MoneyField label="Valor do desconto" cents={x.value} onChange={(c) => setSlice(x.id, { value: c })} />}
              <label className="field">
                <span>Chance (%)</span>
                <input className="input num" type="number" min={1} max={100} value={x.chance || ""} onChange={(e) => setSlice(x.id, { chance: int(e.target.value) })} />
              </label>
              <MoneyField label="Compra mínima" cents={x.minCents} onChange={(c) => setSlice(x.id, { minCents: c })} />
              <label className="field">
                <span>Validade (dias)</span>
                <input className="input num" type="number" min={1} max={90} value={x.days || ""} onChange={(e) => setSlice(x.id, { days: int(e.target.value) })} />
              </label>
              <MoneyField label="Custo estimado" cents={x.costCents} onChange={(c) => setSlice(x.id, { costCents: c })} />
            </div>
          </li>
        ))}
      </ol>
      <div className="loy-actions">
        <button type="button" className="btn" disabled={wheel.slices.length >= 10} onClick={() => setWheel({ slices: [...wheel.slices, { id: `s${Date.now().toString(36)}`, kind: "pct", value: 5, chance: 0, minCents: 3000, days: 7, costCents: 150 }] })}>Adicionar fatia</button>
        <button type="button" className="btn" onClick={() => setWheel({ slices: splitEven(wheel.slices) })}>Dividir as chances por igual</button>
        <button type="button" className="btn" disabled={!!invalidSlices(wheel.slices)} onClick={() => void spin()}>Testar giro</button>
      </div>
      <p className="loy-sum num">Soma das chances: <strong>{sum}%</strong>. Custo médio por giro: <strong>{money(averageCost(wheel.slices))}</strong>.</p>
      {test && <p className="muted" role="status">{test}</p>}

      <h3>Regras gerais</h3>
      {check("autoOpen", "Abrir sozinha", "Abre uma vez por visita, com o cliente parado no cardápio. Desligado, fica só o cartão no topo.")}
      {s.autoOpen && (
        <label className="field loy-narrow">
          <span>Depois de quantos segundos</span>
          <input className="input num" type="number" min={3} max={120} value={s.autoOpenSeconds || ""} onChange={(e) => set({ autoOpenSeconds: int(e.target.value) })} />
        </label>
      )}
      {check("spinAgain", "Girar de novo", "Desligado: um giro por WhatsApp, para sempre.")}
      {s.spinAgain && (
        <label className="field loy-narrow">
          <span>Depois de quantos dias</span>
          <input className="input num" type="number" min={1} max={365} value={s.spinAgainDays || ""} onChange={(e) => set({ spinAgainDays: int(e.target.value) })} />
        </label>
      )}
      <div className="loy-narrow">
        <MoneyField label="Teto de gasto por semana (zero = sem teto)" cents={s.weeklyCapCents} onChange={(c) => set({ weeklyCapCents: c })} />
      </div>
      <p className="muted loy-help">Quando o custo estimado dos prêmios usados na semana chega ao teto, a roleta sai do cardápio até segunda. Quem já ganhou ainda usa.</p>
      <fieldset className="loy-set">
        <legend>Dias em que a roleta aparece</legend>
        {WEEKDAYS.map((d, i) => (
          <label key={d} className="check">
            <input type="checkbox" checked={s.days.includes(i)} onChange={(e) => set({ days: e.target.checked ? [...s.days, i].sort() : s.days.filter((x) => x !== i) })} />
            <span>{d}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="loy-set">
        <legend>Valer só com item destas categorias (até 5; nenhuma = qualquer item)</legend>
        {categories.map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={s.categories.includes(c.id)} disabled={!s.categories.includes(c.id) && s.categories.length >= 5} onChange={(e) => set({ categories: e.target.checked ? [...s.categories, c.id] : s.categories.filter((x) => x !== c.id) })} />
            <span>{c.name}</span>
          </label>
        ))}
      </fieldset>
      {check("notOnPromo", "Não valer com item em promoção", "Se a sacola tiver item com preço promocional, o prêmio não entra.")}
      {check("pixOnly", "Valer só em pedido pago no Pix", onlinePay ? "Pix pelo cardápio." : "O pagamento online está desligado: esta regra não tem efeito agora.", !onlinePay && !s.pixOnly)}
      {check("withCashback", "Pode usar junto com o cashback", "Desligado, o cliente escolhe um dos dois no pedido.")}
      {check("importedCountAsCustomer", "Importado com pedidos já é cliente", "Clientes importados do Brendi que têm histórico de pedidos giram a roleta \"Já é cliente\".")}
      {check("showOnCounter", "Mostrar no cardápio do balcão", "Para quem abre pelo QR Code do balcão. Pelo QR da mesa ela nunca aparece. Os links estão em Integrações.")}
      {check("showChances", "Mostrar as chances em \"Como funciona\"", "O cliente vê a chance de cada prêmio.")}
      <p className="muted loy-help">Um prêmio por pedido, aplicado sozinho no pagamento pelo cardápio. Com mais de um guardado, entra o de maior desconto.</p>

      {(problem || erro) && <p className="field-error" role="alert">{problem ?? erro}</p>}
      <div className="settings-save">
        <button type="submit" className="btn btn--primary" disabled={busy || !!problem || !dirty}>Salvar roleta</button>
        {ok && !dirty && <span className="muted" role="status">Salvo.</span>}
      </div>
    </form>
  );
}
