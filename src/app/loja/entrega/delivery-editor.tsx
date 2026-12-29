"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import type { RouteData } from "./route-map";
import { salvarEntrega } from "./actions";
import { IconAlert, IconInfo, IconPlus } from "@/components/icons";
import { km, money, signedMoney } from "@/lib/money";
import { MoneyField } from "@/components/money-field";
import { quote } from "@/lib/delivery";
import type { DeliverySettings, DistanceBand } from "@/lib/types";

const RouteMap = dynamic(() => import("./route-map"), { ssr: false, loading: () => <div className="route-map-box route-map-loading">Carregando o mapa…</div> });

export function DeliveryEditor({ initialBands, initialSettings, storeSlug }: { initialBands: DistanceBand[]; initialSettings: DeliverySettings; storeSlug: string }) {
  const [bands, setBands] = useState(initialBands);
  const [settings, setSettings] = useState(initialSettings);
  const [address, setAddress] = useState("Rua Exemplo, 1200, Canudos");
  const [checked, setChecked] = useState({ address: "Rua Exemplo, 1200, Canudos (exemplo)", km: 6.4 });
  const [testErr, setTestErr] = useState<string | null>(null);
  // mapa do Google com a rota do último endereço calculado; sem ele, fica o desenho
  const [route, setRoute] = useState<RouteData | null>(null);
  const [mapErr, setMapErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(true);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await salvarEntrega(bands, settings);
      if (r.erro) return setMsg({ erro: r.erro });
      setSaved(true);
      setMsg({ ok: "Tabela salva. O cardápio e o cálculo do pedido já usam estes valores." });
    });

  const q = quote(bands, settings, checked.km);
  const update = (id: string, patch: Partial<DistanceBand>) => {
    setBands((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setSaved(false);
  };
  const addBand = () => {
    const last = bands[bands.length - 1];
    setBands([...bands, { ...last, id: `b${bands.length + 1}`, upToKm: last.upToKm + 1 }]);
    setSettings((s) => ({ ...s, maxRadiusKm: last.upToKm + 1 }));
    setSaved(false);
  };
  const paidByStore = bands.filter((b) => b.customerFeeCents - b.courierPayoutCents < 0);
  const lastLoss = paidByStore.length ? Math.max(...paidByStore.map((b) => b.upToKm)) : 0;

  return (
    <>
      <section className="panel tester" aria-labelledby="tester-title">
        <div className="result">
          <h2 id="tester-title">Testar um endereço</h2>
          <form
            className="tester-form"
            onSubmit={(e) => {
              e.preventDefault();
              setTestErr(null);
              void fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, endereco: address }) })
                .then(async (r) => {
                  const b = (await r.json().catch(() => ({}))) as { km?: number; endereco?: string; erro?: string };
                  if (!r.ok || typeof b.km !== "number") return setTestErr(b.erro ?? "Não foi possível calcular.");
                  setChecked({ address: b.endereco ?? address, km: b.km });
                  setMapErr(null);
                  void fetch(`/api/pedidos/rota?loja=${encodeURIComponent(storeSlug)}&endereco=${encodeURIComponent(address)}`)
                    .then(async (r) => {
                      const d = (await r.json().catch(() => ({}))) as RouteData & { erro?: string };
                      if (!r.ok || !d.polyline) return setMapErr(d.erro ?? "O mapa não carregou.");
                      setRoute(d);
                    })
                    .catch(() => setMapErr("Sem conexão para carregar o mapa."));
                })
                .catch(() => setTestErr("Sem conexão."));
            }}
          >
            <label className="field">
              <span>Endereço do cliente</span>
              <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" />
            </label>
            <button type="submit" className="btn">Calcular</button>
          </form>
          {testErr && <p className="notice notice--alert" role="alert">{testErr}</p>}
          {q.ok ? (
            <dl className="kv">
              <dt>Distância pela rota</dt>
              <dd className="big">{km(q.distanceKm)}</dd>
              <dt>Faixa</dt>
              <dd>até {q.band.upToKm} km, {q.band.etaMin} min</dd>
              <dt>Taxa do cliente</dt>
              <dd>{money(q.feeCents)}</dd>
              <dt>Repasse do motoboy</dt>
              <dd>{money(q.payoutCents)}</dd>
              <dt>Saldo da loja</dt>
              <dd><Saldo cents={q.balanceCents} /></dd>
            </dl>
          ) : (
            <div className="notice notice--alert">
              <IconAlert size={18} />
              <span>
                <strong>{km(q.distanceKm)}, fora do raio de {settings.maxRadiusKm} km.</strong> No cardápio, esse endereço aparece só com retirada na loja.
              </span>
            </div>
          )}
        </div>
        <figure className="map" style={{ margin: 0 }}>
          {route && !mapErr ? (
            <>
              <RouteMap route={route} label={`Mapa com a rota da loja até ${checked.address}. Arraste para mover; use + e − para aproximar.`} />
              <figcaption>Rota de carro pelo Google: L é a loja, C é o cliente. Arraste o mapa e use + e − para o zoom.</figcaption>
            </>
          ) : (
            <>
              <RouteSketch distance={checked.km} max={settings.maxRadiusKm} />
              <figcaption>{mapErr ? `Desenho ilustrativo. ${mapErr}` : "Desenho ilustrativo. Calcule um endereço para ver o mapa com a rota."}</figcaption>
            </>
          )}
        </figure>
      </section>

      <section className="panel settings-row" aria-label="Limites da entrega">
        <label className="field">
          <span>Raio máximo</span>
          <select
            className="input"
            value={settings.maxRadiusKm}
            onChange={(e) => {
              setSettings({ ...settings, maxRadiusKm: Number(e.target.value) });
              setSaved(false);
            }}
          >
            {bands.map((b) => (
              <option key={b.id} value={b.upToKm}>{b.upToKm} km</option>
            ))}
          </select>
        </label>
        <MoneyField
          label="Pedido mínimo para entrega"
          cents={settings.minOrderCents}
          onChange={(c) => {
            setSettings({ ...settings, minOrderCents: c });
            setSaved(false);
          }}
        />
        <div className="field">
          <span>Grátis a partir de</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              role="switch"
              aria-checked={settings.freeAboveCents !== null}
              className="switch"
              onClick={() => {
                setSettings({ ...settings, freeAboveCents: settings.freeAboveCents === null ? 15000 : null });
                setSaved(false);
              }}
            >
              <span className="switch-track"><span className="switch-knob" /></span>
              {settings.freeAboveCents === null ? "Desligado" : "Ligado"}
            </button>
            {settings.freeAboveCents !== null && (
              <MoneyField
                label="Valor do pedido para entrega grátis"
                hideLabel
                cents={settings.freeAboveCents}
                onChange={(c) => setSettings({ ...settings, freeAboveCents: c })}
              />
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="bands-title" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="page-head">
          <div>
            <h2 id="bands-title" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>{bands.length} faixas de 1 km</h2>
            <p>Saldo da loja = taxa do cliente menos repasse do motoboy.</p>
          </div>
          <div className="page-actions">
            <button type="button" className="btn" onClick={addBand}><IconPlus />Nova faixa</button>
            <button type="button" className="btn btn--primary" disabled={saved || pending} onClick={save}>
              {pending ? "Salvando…" : saved ? "Tabela salva" : "Salvar tabela"}
            </button>
          </div>
        </div>
        {!saved && !msg.erro && <p className="notice" role="status">Há mudanças não salvas. O cardápio continua com a tabela anterior até você salvar.</p>}
        {msg.erro && <p className="notice notice--alert" role="alert">{msg.erro}</p>}
        {saved && msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
        <div className="table-wrap bands">
          <table className="table">
            <thead>
              <tr>
                <th>Distância pela rota</th>
                <th className="r">Tempo</th>
                <th className="r">Taxa do cliente</th>
                <th className="r">Repasse do motoboy</th>
                <th className="r">Saldo da loja</th>
              </tr>
            </thead>
            <tbody>
              {bands.map((b) => {
                const out = b.upToKm > settings.maxRadiusKm;
                return (
                  <tr key={b.id} style={out ? { opacity: 0.5 } : undefined}>
                    <td>Até {b.upToKm} km{out && <span className="muted"> (fora do raio)</span>}</td>
                    <td className="r">
                      <label className="sr-only" htmlFor={`eta-${b.id}`}>Tempo até {b.upToKm} km, em minutos</label>
                      <input id={`eta-${b.id}`} className="input input-num num" inputMode="numeric" value={b.etaMin} onChange={(e) => update(b.id, { etaMin: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                    </td>
                    <td className="r">
                      <MoneyField label={`Taxa do cliente até ${b.upToKm} km`} hideLabel cents={b.customerFeeCents} onChange={(c) => update(b.id, { customerFeeCents: c })} />
                    </td>
                    <td className="r">
                      <MoneyField label={`Repasse do motoboy até ${b.upToKm} km`} hideLabel cents={b.courierPayoutCents} onChange={(c) => update(b.id, { courierPayoutCents: c })} />
                    </td>
                    <td className="r"><Saldo cents={b.customerFeeCents - b.courierPayoutCents} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {lastLoss > 0 && (
          <div className="notice">
            <IconInfo size={18} />
            <span>
              <strong>Até {lastLoss} km a loja paga parte da entrega.</strong> Nessas faixas o repasse do motoboy é maior que a taxa cobrada do cliente. Endereço fora do raio máximo não aparece como opção de entrega no cardápio.
            </span>
          </div>
        )}
      </section>
    </>
  );
}

function Saldo({ cents }: { cents: number }) {
  const cls = cents < 0 ? "saldo--neg" : cents > 0 ? "saldo--pos" : "saldo--zero";
  return <span className={`saldo ${cls}`}>{signedMoney(cents)}</span>;
}

function RouteSketch({ distance, max }: { distance: number; max: number }) {
  const r = Math.min(distance / max, 1.15);
  const x = 60 + r * 300;
  const out = distance > max;
  return (
    <svg viewBox="0 0 420 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <circle cx="60" cy="150" r="300" fill="none" stroke="var(--rule-strong)" strokeDasharray="4 6" />
      <path d={`M60 150 C 120 150, 140 70, 200 90 S ${x - 40} 60, ${x} 70`} fill="none" stroke={out ? "var(--alert)" : "var(--accent)"} strokeWidth="4" strokeLinecap="round" />
      <circle cx="60" cy="150" r="9" fill="var(--ink)" />
      <circle cx={x} cy="70" r="9" fill={out ? "var(--alert)" : "var(--accent)"} />
      <text x="76" y="174" fontSize="12" fill="var(--ink-2)">Loja</text>
      <text x={Math.min(x + 14, 330)} y="62" fontSize="12" fill="var(--ink-2)">{km(distance)}</text>
    </svg>
  );
}
