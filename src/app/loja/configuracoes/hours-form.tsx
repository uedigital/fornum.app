"use client";

import { useState, useTransition } from "react";
import { currentPeriod, emptyHours, nextOpening, SLOT_MIN, WEEKDAYS, whenLabel, type Scheduling, type StoreHours } from "@/lib/hours";
import { salvarHorarios } from "./mode-actions";

export function HoursForm({ hours, scheduling }: { hours: StoreHours | null; scheduling: Scheduling }) {
  const [h, setH] = useState<StoreHours>(hours ?? emptyHours());
  const [sch, setSch] = useState(scheduling);
  const [perSlot, setPerSlot] = useState(String(scheduling.perSlot));
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [pending, start] = useTransition();
  const setDay = (i: number, patch: Partial<StoreHours["days"][number]>) => setH({ days: h.days.map((d, k) => (k === i ? { ...d, ...patch } : d)) });
  const n = Number(perSlot);
  const cur = currentPeriod(h);
  const next = nextOpening(h);
  const status = cur === "sempre" ? "Nenhum dia marcado como aberto: o cardápio aceita pedido a qualquer hora." : cur ? "Pelo horário acima, a loja está aberta agora." : next ? `Pelo horário acima, a loja está fechada e abre ${whenLabel(next.start)}.` : "";

  return (
    <form
      className="hours-form"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg({});
        start(async () => {
          const r = await salvarHorarios(h, { enabled: sch.enabled, perSlot: n });
          setMsg(r.erro ? { erro: r.erro } : { ok: "Horários salvos. O cardápio já segue este horário." });
        });
      }}
    >
      <p className="muted">O cardápio só aceita pedido dentro deste horário. Se fechar depois da meia-noite, ponha o fechamento menor que a abertura (ex.: 18:30 às 00:30).</p>
      <ul className="hours-list">
        {h.days.map((d, i) => (
          <li key={i} className={d.open ? undefined : "is-off"}>
            <label className="hours-day">
              <input type="checkbox" checked={d.open} onChange={(e) => setDay(i, { open: e.target.checked })} />
              <strong>{WEEKDAYS[i]}</strong>
            </label>
            {d.open ? (
              <span className="hours-times">
                <label>
                  <span className="sr-only">Abre</span>
                  <input className="input" type="time" step={900} value={d.from} onChange={(e) => setDay(i, { from: e.target.value })} required />
                </label>
                <span aria-hidden="true">às</span>
                <label>
                  <span className="sr-only">Fecha</span>
                  <input className="input" type="time" step={900} value={d.to} onChange={(e) => setDay(i, { to: e.target.value })} required />
                </label>
              </span>
            ) : (
              <span className="muted">Fechado</span>
            )}
          </li>
        ))}
      </ul>
      {status && <p className="notice">{status}</p>}

      <h3>Pedidos com a loja fechada</h3>
      <label className="hours-day">
        <input type="checkbox" checked={sch.enabled} onChange={(e) => setSch({ ...sch, enabled: e.target.checked })} />
        <strong>Aceitar pedidos agendados</strong>
      </label>
      <p className="muted">
        {sch.enabled
          ? `Com a loja fechada, o cliente escolhe na hora de pagar: para a abertura ou um horário de ${SLOT_MIN} em ${SLOT_MIN} minutos dentro do próximo expediente. O pedido entra no gestor com a etiqueta "Agendado".`
          : "Com a loja fechada, o cliente vê o cardápio mas não consegue pedir."}
      </p>
      {sch.enabled && (
        <label className="field hours-slot">
          <span>Pedidos aceitos em cada intervalo de {SLOT_MIN} minutos</span>
          <input className="input" type="number" min={1} max={50} value={perSlot} onChange={(e) => setPerSlot(e.target.value)} required />
        </label>
      )}
      {msg.erro && <p className="notice notice--alert" role="alert">{msg.erro}</p>}
      {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      <button className="btn btn--primary" disabled={pending}>{pending ? "Salvando…" : "Salvar horários"}</button>
    </form>
  );
}
