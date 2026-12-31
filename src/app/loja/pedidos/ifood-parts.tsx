"use client";

import { useEffect, useRef, useState } from "react";
import { APP_NAME, ART, type MarketApp } from "@/lib/delivery-apps/apps";

/** Quem leva é o entregador do iFood: a loja só confere o código de coleta. */
export function IfoodPickup({ code, app = "ifood" }: { code: string | null; app?: MarketApp }) {
  const name = APP_NAME[app];
  const a = ART[app];
  return (
    <p className="ifood-pickup">
      Entrega {name}. {code ? <>Código de coleta <strong className="num">{code}</strong></> : `O entregador ${a.do} ${name} retira na loja.`}
    </p>
  );
}

/** Cancelamento com os motivos que o próprio iFood devolve para o pedido. */
export function CancelIfoodDialog({ storeSlug, code, app, confirms, onClose, onSent }: { storeSlug: string; code: string; app: MarketApp; confirms?: boolean; onClose: () => void; onSent: () => void }) {
  const name = APP_NAME[app];
  const a = ART[app];
  const ref = useRef<HTMLDialogElement>(null);
  const [reasons, setReasons] = useState<{ code: string; description: string }[] | null>(null);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (body: object) => {
    const res = await fetch(`/api/pedidos/${app}/${encodeURIComponent(code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, ...body }) });
    const data = (await res.json().catch(() => ({}))) as { erro?: string; motivos?: { code: string; description: string }[] };
    if (!res.ok) throw new Error(data.erro ?? `Não deu para falar com ${a.o} ${name}.`);
    return data;
  };
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    let live = true;
    call({ acao: "motivos" })
      .then((x) => { if (live) setReasons(x.motivos ?? []); })
      .catch((e: Error) => { if (live) setError(e.message); });
    return () => {
      live = false;
      if (d?.open) d.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await call({ acao: "cancelar", cancelamento: pick });
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sem conexão. Tente de novo.");
      setBusy(false);
    }
  };
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="ifood-cancel-title">
      <div className="modal-head">
        <h2 id="ifood-cancel-title">Cancelar {code} {a.no} {name}</h2>
      </div>
      <div className="modal-body">
        {!reasons && !error && <p className="muted">Buscando os motivos {a.no} {name}…</p>}
        {reasons?.length === 0 && <p className="muted">{a.o.toUpperCase()} {name} não permite cancelar este pedido agora. Se precisar, fale pelo Portal do Parceiro.</p>}
        {confirms && <p className="notice">A {name} só cancela pedido aceito: o Fornum aceita e pede o cancelamento em seguida.</p>}
        {!!reasons?.length && (
          <label className="field">
            <span>Motivo</span>
            <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Escolha o motivo</option>
              {reasons.map((r) => <option key={r.code} value={r.code}>{r.description}</option>)}
            </select>
          </label>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>Voltar</button>
        <button type="button" className="btn btn--danger" disabled={!pick || busy} onClick={() => void send()}>{busy ? "Enviando…" : "Cancelar pedido"}</button>
      </div>
    </dialog>
  );
}

/** Saída de reserva quando o CON não chega: muda só no Fornum. */
export function FinishIfoodDialog({ code, app, onClose, onConfirm }: { app: MarketApp; code: string; onClose: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="ifood-finish-title">
      <div className="modal-head">
        <h2 id="ifood-finish-title">Finalizar {code}</h2>
      </div>
      <div className="modal-body">
        <p>{ART[app].o.toUpperCase()} {APP_NAME[app]} ainda não confirmou a entrega. Finalizar só no Fornum?</p>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>Voltar</button>
        <button type="button" className="btn btn--primary" onClick={onConfirm}>Finalizar</button>
      </div>
    </dialog>
  );
}
