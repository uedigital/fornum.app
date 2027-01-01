"use client";

import { useEffect, useRef, useState } from "react";
import { IconAlert } from "@/components/icons";
import { actionText, reasonText, timeoutText, type Dispute, type DisputeAnswer } from "@/lib/ifood/dispute-types";
import { money } from "@/lib/money";

const until = (iso: string) => {
  const d = new Date(iso);
  const tz = { timeZone: "America/Sao_Paulo" } as const;
  const day = (x: Date) => x.toLocaleDateString("pt-BR", { ...tz, day: "2-digit", month: "2-digit" });
  const time = d.toLocaleTimeString("pt-BR", { ...tz, hour: "2-digit", minute: "2-digit" });
  return day(d) === day(new Date()) ? time : `${day(d)}, ${time}`;
};

/** "12,50", "12.50" e "1.250,00" em centavos; qualquer outra coisa vale zero (não envia) */
const toCents = (v: string) => {
  const t = v.trim();
  const n = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : 0;
};

/** Clientes do iFood esperando resposta. Fica no alto do quadro porque o pedido pode já ter sido entregue. */
export function Disputes({ list, storeSlug, onSent }: { list: Dispute[]; storeSlug: string; onSent: (code: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = list.find((d) => d.id === openId);
  return (
    <>
      {list.map((d) => (
        <div key={d.id} className="notice notice--alert dispute" role="alert">
          <IconAlert size={18} />
          <span>
            <strong>{d.code}: {d.customer} pede {actionText(d.action)}.</strong>{" "}
            {d.expiresAt && <>Responda até {until(d.expiresAt)}. </>}{timeoutText(d.timeoutAction)}
          </span>
          <button type="button" className="btn btn--sm" onClick={() => setOpenId(d.id)}>Responder</button>
        </div>
      ))}
      {open && <DisputeDialog key={open.id} d={open} storeSlug={storeSlug} onClose={() => setOpenId(null)} onSent={() => { setOpenId(null); onSent(open.code); }} />}
    </>
  );
}

function DisputeDialog({ d, storeSlug, onClose, onSent }: { d: Dispute; storeSlug: string; onClose: () => void; onSent: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  /** "aceitar", "recusar" ou o id da oferta */
  const [pick, setPick] = useState("");
  const [reason, setReason] = useState("");
  const [value, setValue] = useState("");
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);
  const offer = d.offers.find((o) => o.id === pick);
  const cents = toCents(value);
  const reasons = pick === "aceitar" ? d.acceptReasons : offer?.type === "ADDITIONAL_TIME" ? offer.reasons : [];
  const ready =
    pick === "aceitar" ? !reasons.length || !!reason
      : pick === "recusar" ? !!reason.trim()
      : offer?.type === "ADDITIONAL_TIME" ? !!minutes && (!reasons.length || !!reason)
      : !!offer && cents > 0 && cents <= offer.maxCents;
  const choose = (v: string) => { setPick(v); setReason(""); setError(null); };
  const send = async () => {
    setBusy(true);
    setError(null);
    const answer: DisputeAnswer =
      pick === "aceitar" ? { resposta: "aceitar", motivo: reason || undefined }
        : pick === "recusar" ? { resposta: "recusar", motivo: reason }
        : offer?.type === "ADDITIONAL_TIME" ? { resposta: "propor", oferta: pick, minutos: Number(minutes), motivo: reason }
        : { resposta: "propor", oferta: pick, valorCents: cents };
    const res = await fetch("/api/pedidos/ifood/disputas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, id: d.id, ...answer }) }).catch(() => null);
    if (res?.ok) return onSent();
    setError(((await res?.json().catch(() => null)) as { erro?: string } | null | undefined)?.erro ?? "Sem conexão. Tente de novo.");
    setBusy(false);
  };
  const radio = (v: string, label: string) => (
    <label key={v} className="check">
      <input type="radio" name="dispute" value={v} checked={pick === v} onChange={() => choose(v)} />
      <span>{label}</span>
    </label>
  );
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="dispute-title">
      <div className="modal-head">
        <h2 id="dispute-title">Responder ao cliente, {d.code}</h2>
      </div>
      <div className="modal-body">
        <p><strong>{d.customer}</strong> pede {actionText(d.action)}.{d.message && <> “{d.message}”</>}</p>
        {d.items.length > 0 && (
          <ul className="dispute-items">
            {d.items.map((i, k) => <li key={k}>{i.qty}x {i.name}{i.cents > 0 && <>, {money(i.cents)}</>}{i.reason && <>: {i.reason}</>}</li>)}
          </ul>
        )}
        {d.photos > 0 && (
          <div className="dispute-photos">
            {Array.from({ length: d.photos }, (_, n) => {
              const src = `/api/pedidos/ifood/disputas?loja=${encodeURIComponent(storeSlug)}&id=${encodeURIComponent(d.id)}&n=${n}`;
              // eslint-disable-next-line @next/next/no-img-element
              return <a key={n} href={src} target="_blank" rel="noreferrer"><img src={src} alt={`Foto ${n + 1} enviada pelo cliente`} /></a>;
            })}
          </div>
        )}
        <fieldset className="dispute-options">
          <legend>Sua resposta</legend>
          {radio("aceitar", "Aceitar o pedido do cliente")}
          {d.offers.map((o) => radio(o.id, o.type === "ADDITIONAL_TIME" ? "Pedir mais tempo" : `Propor ${o.type === "REFUND" ? "reembolso" : "um benefício"} de até ${money(o.maxCents)}`))}
          {d.canReject && radio("recusar", "Recusar")}
        </fieldset>
        {offer && offer.type !== "ADDITIONAL_TIME" && (
          <label className="field">
            <span>Valor em reais, até {money(offer.maxCents)}</span>
            <input className="input" inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
        )}
        {offer?.type === "ADDITIONAL_TIME" && (
          <label className="field">
            <span>Quanto tempo a mais</span>
            <select className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)}>
              <option value="">Escolha</option>
              {offer.minutes.map((m) => <option key={m} value={m}>{m} minutos</option>)}
            </select>
          </label>
        )}
        {reasons.length > 0 && (
          <label className="field">
            <span>Motivo</span>
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Escolha o motivo</option>
              {reasons.map((r) => <option key={r} value={r}>{reasonText(r)}</option>)}
            </select>
          </label>
        )}
        {pick === "recusar" && (
          <label className="field">
            <span>Motivo da recusa</span>
            <textarea className="input" rows={3} maxLength={250} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <p className="muted">{d.expiresAt && <>Responda até {until(d.expiresAt)}. </>}{timeoutText(d.timeoutAction)} A resposta não pode ser mudada depois.</p>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>Voltar</button>
        <button type="button" className="btn btn--primary" disabled={!ready || busy} onClick={() => void send()}>{busy ? "Enviando…" : "Enviar resposta"}</button>
      </div>
    </dialog>
  );
}
