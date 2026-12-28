"use client";

import { useState } from "react";
import { IconCopy, IconPlus } from "@/components/icons";
import { km } from "@/lib/money";
import type { CourierCheck } from "@/lib/data/courier-checks";
import type { StoreCourier } from "@/lib/data/couriers";
import { cadastrarMotoboy, removerMotoboy, trocarLink } from "./actions";
import type { Courier, CourierLocation } from "@/lib/types";

const BASE = "https://fornum.vercel.app/m/";


const STATUS: Record<CourierLocation["status"], { label: string; cls: string }> = {
  em_rota: { label: "Em rota", cls: "tag--accent" },
  na_loja: { label: "Na loja", cls: "tag--ok" },
  sem_sinal: { label: "Sem sinal", cls: "tag--alert" },
};

export function TeamPanel({ couriers: initial, locations, storeLocation, canRemove, checks }: { couriers: StoreCourier[]; locations: CourierLocation[]; storeLocation: { lat: number; lng: number }; canRemove: boolean; checks: CourierCheck[] }) {
  const [couriers, setCouriers] = useState(initial);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checkOf = (id: string) => checks.find((c) => c.courierId === id);
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const loc = (id: string) => locations.find((l) => l.courierId === id);
  const phoneOk = phone.replace(/\D/g, "").length >= 10;

  const copy = async (c: Courier) => {
    try {
      await navigator.clipboard.writeText(BASE + c.token);
      setCopied(c.id);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setNotice(`Não consegui copiar. O link de ${c.name} é ${BASE + c.token}`);
    }
  };
  const sendLink = (c: Courier) =>
    `https://wa.me/55${c.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
      `${c.name}, este é o seu link de entregas da loja: ${BASE + c.token}\nNão passe para ninguém: com ele dá para finalizar entregas no seu nome.`,
    )}`;

  return (
    <>
      <section className="team" aria-labelledby="loc-title">
        <div className="page-head">
          <div>
            <h2 id="loc-title" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Onde estão os motoboys</h2>
            <p>Posição enviada pelo app do motoboy durante o turno. No sistema, aparece no mapa do Google.</p>
          </div>
        </div>
        <div className="loc-grid">
          <figure className="loc-map" aria-label="Mapa ilustrativo com a loja e os motoboys">
            <MapSketch couriers={couriers} locations={locations} store={storeLocation} />
            <figcaption>Desenho ilustrativo com posições de exemplo.</figcaption>
          </figure>
          <ul className="loc-list">
            {couriers.map((c) => {
              const l = loc(c.id);
              return (
                <li key={c.id}>
                  <div>
                    <strong>{c.name}</strong>
                    {l ? <span className={`tag ${STATUS[l.status].cls}`}>{STATUS[l.status].label}{l.orderCode ? `, ${l.orderCode}` : ""}</span> : <span className="tag tag--muted">Fora do turno</span>}
                  </div>
                  {l ? (
                    <span className="muted num">
                      {l.status === "na_loja" ? "Na loja" : `${km(l.kmFromStore)} da loja`}, há {l.minutesAgo === 0 ? "menos de 1" : l.minutesAgo} min
                      {l.status === "sem_sinal" && ". Sem posição nova: celular sem internet ou app fechado."}
                    </span>
                  ) : (
                    <span className="muted">Sem posição: o app só envia durante o turno.</span>
                  )}
                  {l && (
                    <a href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`} target="_blank" rel="noreferrer">Ver no Google Maps</a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="team" aria-labelledby="team-title">
        <div className="page-head">
          <div>
            <h2 id="team-title" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Equipe e links</h2>
            <p>Cada motoboy tem um link próprio, que funciona como senha. Motoboy novo ganha link novo. Se alguém sair da equipe ou o link vazar, troque: o antigo para de funcionar na hora.</p>
          </div>
        </div>
        {notice && <div className="notice" role="status">{notice}</div>}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Motoboy</th><th>WhatsApp</th><th>Link pessoal</th><th><span className="sr-only">Ações</span></th></tr>
            </thead>
            <tbody>
              {couriers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    {c.example && <span className="tag tag--muted">exemplo</span>}
                    {checkOf(c.id) && (
                      <span className="cell-sub">
                        Conferiu {checkOf(c.id)!.orderCodes.length === 1 ? "1 pedido" : `${checkOf(c.id)!.orderCodes.length} pedidos`} às {hhmm(checkOf(c.id)!.checkedAt)}: {checkOf(c.id)!.orderCodes.join(", ")}
                      </span>
                    )}
                  </td>
                  <td className="num">{c.phone}</td>
                  <td className="num link-cell">fornum.vercel.app/m/{c.token}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn--sm" onClick={() => copy(c)}><IconCopy size={14} />{copied === c.id ? "Copiado" : "Copiar"}</button>
                      <a className="btn btn--sm" href={sendLink(c)} target="_blank" rel="noreferrer">Mandar no WhatsApp</a>
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        onClick={() => {
                          if (c.example) return setNotice("Motoboy de exemplo: o link não muda. Cadastre os motoboys reais abaixo.");
                          void trocarLink(c.id).then((r) => {
                            if (r.erro || !r.courier) return setNotice(r.erro ?? "Não foi possível trocar o link.");
                            setCouriers(couriers.map((x) => (x.id === c.id ? r.courier! : x)));
                            setNotice(`Link de ${c.name} trocado. O anterior não abre mais; mande o novo para ele.`);
                          });
                        }}
                      >
                        Trocar link
                      </button>
                      {canRemove && !c.example &&
                        (confirm === c.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn--sm btn--danger"
                              onClick={() => {
                                void removerMotoboy(c.id).then((r) => {
                                  setConfirm(null);
                                  if (r.erro) return setNotice(r.erro);
                                  setCouriers(couriers.filter((x) => x.id !== c.id));
                                  setNotice(`${c.name} saiu da equipe. O link dele parou de funcionar.`);
                                });
                              }}
                            >
                              Remover {c.name}
                            </button>
                            <button type="button" className="btn btn--sm btn--ghost" onClick={() => setConfirm(null)}>Voltar</button>
                          </>
                        ) : (
                          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setConfirm(c.id)}>Remover</button>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          className="panel new-courier"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !phoneOk || busy) return;
            setBusy(true);
            void cadastrarMotoboy(name, phone).then((r) => {
              setBusy(false);
              if (r.erro || !r.courier) return setNotice(r.erro ?? "Não foi possível cadastrar.");
              const c = r.courier;
              setCouriers([c, ...couriers]);
              setNotice(`${c.name} cadastrado com o link fornum.vercel.app/m/${c.token}. Use “Mandar no WhatsApp” para enviar.`);
              setName("");
              setPhone("");
            });
          }}
        >
          <h3>Novo motoboy</h3>
          <label className="field">
            <span>Nome</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label className="field">
            <span>WhatsApp</span>
            <input className="input num" inputMode="tel" placeholder="(51) 99999-9999" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={phone !== "" && !phoneOk ? true : undefined} />
          </label>
          <button type="submit" className="btn btn--primary" disabled={!name.trim() || !phoneOk || busy}><IconPlus />{busy ? "Cadastrando…" : "Cadastrar e gerar link"}</button>
        </form>
      </section>
    </>
  );
}

function MapSketch({ couriers, locations, store }: { couriers: Courier[]; locations: CourierLocation[]; store: { lat: number; lng: number } }) {
  // projeção simples: 1 grau de latitude ~ 111 km; escala para caber 6 km de raio
  const W = 420, H = 300, cx = W / 2, cy = H / 2, scale = 22; // px por km
  const pos = (l: CourierLocation) => {
    const dy = (l.lat - store.lat) * 111;
    const dx = (l.lng - store.lng) * 111 * Math.cos((store.lat * Math.PI) / 180);
    return { x: cx + dx * scale, y: cy - dy * scale };
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label="Loja no centro e motoboys ao redor">
      {[2, 4, 6].map((r) => (
        <g key={r}>
          <circle cx={cx} cy={cy} r={r * scale} fill="none" stroke="var(--rule-strong)" strokeDasharray="3 5" />
          <text x={cx + r * scale + 4} y={cy - 4} fontSize="10" fill="var(--muted)">{r} km</text>
        </g>
      ))}
      <rect x={cx - 7} y={cy - 7} width="14" height="14" rx="2" fill="var(--ink)" />
      <text x={cx + 10} y={cy + 16} fontSize="11" fill="var(--ink-2)">Loja</text>
      {locations.map((l) => {
        const p = pos(l);
        const c = couriers.find((x) => x.id === l.courierId);
        const color = l.status === "sem_sinal" ? "var(--alert)" : l.status === "na_loja" ? "var(--ok)" : "var(--accent)";
        return (
          <g key={l.courierId} opacity={l.status === "sem_sinal" ? 0.6 : 1}>
            <circle cx={p.x} cy={p.y} r="7" fill={color} stroke="var(--white)" strokeWidth="2" />
            {l.status !== "na_loja" && <text x={p.x + 10} y={p.y + 4} fontSize="11" fontWeight="600" fill="var(--ink)">{c?.name}</text>}
          </g>
        );
      })}
    </svg>
  );
}
