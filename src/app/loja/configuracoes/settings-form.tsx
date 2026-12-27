"use client";

import { useState } from "react";
import Link from "next/link";
import { MAX_TABLES, useDiningSettings } from "@/lib/store-settings";
import type { DiningSettings } from "@/lib/types";

export function SettingsForm({ initial }: { initial: DiningSettings }) {
  const [saved, save] = useDiningSettings(initial);
  return <Form key={JSON.stringify(saved)} saved={saved} onSave={save} />;
}

function Form({ saved, onSave }: { saved: DiningSettings; onSave: (s: DiningSettings) => void }) {
  const [d, setD] = useState(saved);
  const [tablesText, setTablesText] = useState(String(saved.tables));
  const [ok, setOk] = useState(false);
  const n = Number(tablesText);
  const tablesErr = !Number.isInteger(n) || n < 1 ? "Informe um número de mesas a partir de 1." : n > MAX_TABLES ? `O máximo é ${MAX_TABLES} mesas.` : null;
  const pctErr = d.serviceFeeOn && (d.serviceFeePct <= 0 || d.serviceFeePct > 20) ? "A taxa de serviço vai de 1% a 20%." : null;
  const invalid = d.enabled && (!!tablesErr || !!pctErr);
  const dirty = JSON.stringify({ ...d, tables: n }) !== JSON.stringify(saved);

  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        onSave({ ...d, tables: d.enabled ? n : d.tables });
        setOk(true);
      }}
    >
      <section className="panel settings-block" aria-labelledby="atd">
        <h2 id="atd">Formas de atendimento</h2>
        <div className="settings-row">
          <div>
            <strong>Delivery</strong>
            <p className="muted">Entrega por km, com as faixas da tela Entrega.</p>
          </div>
          <span className="tag tag--ok">Ligado</span>
        </div>
        <div className="settings-row">
          <div>
            <strong>Retirada na loja</strong>
            <p className="muted">O cliente busca no balcão.</p>
          </div>
          <span className="tag tag--ok">Ligado</span>
        </div>
        <div className="settings-row">
          <div>
            <strong>Consumo local (mesas)</strong>
            <p className="muted">Salão com mesas, comanda por rodada e conta na mesa. Ligado, aparece a aba Mesas.</p>
          </div>
          <button type="button" role="switch" aria-checked={d.enabled} className="switch" onClick={() => { setD({ ...d, enabled: !d.enabled }); setOk(false); }}>
            <span className="switch-track"><span className="switch-knob" /></span>
            {d.enabled ? "Ligado" : "Desligado"}
          </button>
        </div>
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
        <button type="submit" className="btn btn--primary" disabled={invalid || !dirty}>Salvar configurações</button>
        {ok && !dirty && <span className="muted" role="status">Salvo. {saved.enabled ? <Link href="/loja/mesas">Ver as mesas</Link> : "Consumo local desligado."}</span>}
      </div>
      <p className="muted" style={{ fontSize: "var(--t-xs)" }}>No protótipo, as configurações ficam guardadas neste navegador.</p>
    </form>
  );
}
