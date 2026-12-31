"use client";

import { useState } from "react";
import Link from "next/link";
import { MAX_TABLES } from "@/lib/store-limits";
import { announceDining, useDiningSettings } from "@/lib/store-settings";
import type { DiningSettings } from "@/lib/types";

export function SettingsForm({ initial }: { initial: DiningSettings }) {
  const saved = useDiningSettings(initial);
  const [ok, setOk] = useState(false);
  return <Form key={JSON.stringify(saved)} saved={saved} ok={ok} setOk={setOk} />;
}

function Form({ saved, ok, setOk }: { saved: DiningSettings; ok: boolean; setOk: (v: boolean) => void }) {
  const [d, setD] = useState(saved);
  const [tablesText, setTablesText] = useState(String(saved.tables));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(tablesText);
  const tablesErr = !Number.isInteger(n) || n < 1 ? "Informe um número de mesas a partir de 1." : n > MAX_TABLES ? `O máximo é ${MAX_TABLES} mesas.` : null;
  const pctErr = d.serviceFeeOn && (d.serviceFeePct <= 0 || d.serviceFeePct > 20) ? "A taxa de serviço vai de 1% a 20%." : null;
  const modeErr = !d.delivery && !d.pickup ? "Deixe ao menos Delivery ou Retirada ligado." : null;
  const invalid = !!modeErr || (d.enabled && (!!tablesErr || !!pctErr));
  const dirty = JSON.stringify({ ...d, tables: n }) !== JSON.stringify(saved);

  return (
    <form
      className="settings"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid || busy) return;
        setBusy(true);
        setError(null);
        // com o salão desligado, um percentual pela metade não pode travar o salvar
        const next = { ...d, tables: d.enabled ? n : saved.tables, serviceFeePct: pctErr || !d.serviceFeePct ? saved.serviceFeePct : d.serviceFeePct };
        try {
          const r = await fetch("/api/configuracoes/atendimento", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
          const b = (await r.json().catch(() => ({}))) as { atendimento?: DiningSettings; erro?: string };
          if (!r.ok || !b.atendimento) return setError(b.erro ?? "Não foi possível salvar. Entre de novo e tente outra vez.");
          setOk(true);
          announceDining(b.atendimento);
        } catch {
          setError("Sem conexão. Tente de novo.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="panel settings-block" aria-labelledby="atd">
        <h2 id="atd">Formas de atendimento</h2>
        <div className="settings-row">
          <div>
            <strong>Delivery</strong>
            <p className="muted">Entrega por km, com as faixas da tela Entrega.</p>
          </div>
          <button type="button" role="switch" aria-checked={d.delivery} aria-label="Delivery" className="switch" onClick={() => { setD({ ...d, delivery: !d.delivery }); setOk(false); }}>
            <span className="switch-track"><span className="switch-knob" /></span>
            {d.delivery ? "Ligado" : "Desligado"}
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Retirada na loja</strong>
            <p className="muted">O cliente busca no balcão.</p>
          </div>
          <button type="button" role="switch" aria-checked={d.pickup} aria-label="Retirada na loja" className="switch" onClick={() => { setD({ ...d, pickup: !d.pickup }); setOk(false); }}>
            <span className="switch-track"><span className="switch-knob" /></span>
            {d.pickup ? "Ligado" : "Desligado"}
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Consumo local (mesas)</strong>
            <p className="muted">Salão com mesas, comanda por rodada e conta na mesa. Ligado, aparece a aba Mesas.</p>
          </div>
          <button type="button" role="switch" aria-checked={d.enabled} aria-label="Consumo local" className="switch" onClick={() => { setD({ ...d, enabled: !d.enabled }); setOk(false); }}>
            <span className="switch-track"><span className="switch-knob" /></span>
            {d.enabled ? "Ligado" : "Desligado"}
          </button>
        </div>
        {modeErr && <p className="field-error" role="alert">{modeErr}</p>}
      </section>

      {d.enabled && (
        <section className="panel settings-block" aria-labelledby="sal">
          <h2 id="sal">Salão</h2>
          <label className="field" style={{ maxWidth: 260 }}>
            <span>Quantidade de mesas</span>
            <input
              className="input num"
              inputMode="numeric"
              value={tablesText}
              aria-invalid={tablesErr ? true : undefined}
              aria-describedby="mesas-help"
              onChange={(e) => { setTablesText(e.target.value.replace(/\D/g, "").slice(0, 4)); setOk(false); }}
            />
            <small id="mesas-help" className={tablesErr ? "field-error" : "muted"}>
              {tablesErr ?? `Começa com 100. Pode ser de 1 a ${MAX_TABLES}; as mesas são numeradas na ordem.`}
            </small>
          </label>

          <fieldset className="rules-radio">
            <legend>Taxa de serviço</legend>
            <label className="check">
              <input type="radio" name="servico" checked={!d.serviceFeeOn} onChange={() => { setD({ ...d, serviceFeeOn: false }); setOk(false); }} />
              <span>Não cobrar<small>A conta da mesa fecha só com o consumo.</small></span>
            </label>
            <label className="check">
              <input type="radio" name="servico" checked={d.serviceFeeOn} onChange={() => { setD({ ...d, serviceFeeOn: true }); setOk(false); }} />
              <span>Cobrar taxa de serviço<small>Aparece separada na conta; o garçom pode tirar se o cliente pedir.</small></span>
            </label>
            {d.serviceFeeOn && (
              <label className="pct" style={{ marginLeft: 26 }}>
                <span className="sr-only">Percentual da taxa de serviço</span>
                <input className="input num" type="number" min={1} max={20} value={d.serviceFeePct} aria-invalid={pctErr ? true : undefined} onChange={(e) => { setD({ ...d, serviceFeePct: Number(e.target.value) || 0 }); setOk(false); }} />
                <span>%</span>
              </label>
            )}
            {pctErr && <span className="field-error">{pctErr}</span>}
          </fieldset>
        </section>
      )}

      <div className="settings-save">
        <button type="submit" className="btn btn--primary" disabled={invalid || !dirty || busy}>{busy ? "Salvando…" : "Salvar configurações"}</button>
        {ok && !dirty && <span className="muted" role="status">Salvo. {saved.enabled ? <Link href="/loja/mesas">Ver as mesas</Link> : "Consumo local desligado."}</span>}
      </div>
      {error && <p className="notice notice--alert" role="alert">{error}</p>}
    </form>
  );
}
