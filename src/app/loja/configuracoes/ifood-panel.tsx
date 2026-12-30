"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { IfoodEventError, IfoodLink } from "@/lib/ifood/stores";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function IfoodPanel({ credentials, link, status, errors, job }: {
  credentials: boolean;
  link: IfoodLink | null;
  status: { ok: boolean; text: string } | null;
  errors: IfoodEventError[];
  job: { on: boolean; why?: string };
}) {
  const router = useRouter();
  const [merchantId, setMerchantId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [leaving, setLeaving] = useState(false);
  // o interruptor responde na hora; o servidor confirma depois
  const [auto, setAuto] = useState<boolean | null>(null);
  const send = async (body: object, ok: string) => {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/ifood", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      setMsg({ ok });
      setLeaving(false);
      router.refresh();
    } catch (e) {
      setAuto(null);
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="int-block ifood-card">
      <div className="conv-token-head">
        <h3>iFood</h3>
        {credentials ? <span className="tag tag--ok">Credenciais do app configuradas</span> : <span className="tag tag--alert">Credenciais do app não configuradas</span>}
        {link && <span className="tag tag--ok">Loja vinculada</span>}
      </div>
      <p className="muted">Os pedidos do iFood entram no quadro de pedidos, com alarme, e você aceita, marca pronto, despacha ou cancela por aqui.</p>
      {!credentials && <p className="notice">A integração fica desligada até as credenciais do app do iFood (IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET) serem cadastradas na Vercel.</p>}

      {link ? (
        <>
          <dl className="kv-list">
            <dt>Loja no iFood</dt>
            <dd>{link.merchantName || "Sem nome"}<br /><small className="muted">ID {link.merchantId}</small></dd>
            <dt>Vinculada</dt>
            <dd>{when(link.linkedAt)}{link.linkedBy ? `, por ${link.linkedBy}` : ""}</dd>
            {status && (
              <>
                <dt>Situação no iFood</dt>
                <dd><span className={`tag ifood-status ${status.ok ? "tag--ok" : "tag--alert"}`}>{status.text}</span></dd>
              </>
            )}
            <dt>Busca automática</dt>
            <dd>{job.on ? <span className="tag tag--ok">Ligada no Supabase, a cada 30 s</span> : <span className="tag ifood-status">Desligada: {job.why}. Com o quadro de pedidos aberto, a busca continua.</span>}</dd>
          </dl>
          <label className="check">
            <input type="checkbox" checked={auto ?? link.autoAccept} disabled={busy} onChange={(e) => (setAuto(e.target.checked), void send({ acao: "aceite", aceite: e.target.checked }, e.target.checked ? "Aceite automático ligado." : "Aceite automático desligado."))} />
            <span>Aceitar pedidos do iFood automaticamente<small>Sem isso, aceite no quadro em até 8 minutos, senão o iFood cancela.</small></span>
          </label>
          <div className="conv-token-row">
            {leaving ? (
              <>
                <button type="button" className="btn btn--sm btn--danger" disabled={busy} onClick={() => void send({ acao: "desvincular" }, "Loja desvinculada. Os pedidos do iFood param de chegar.")}>Confirmar: desvincular</button>
                <button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(false)}>Manter vinculada</button>
              </>
            ) : (
              <button type="button" className="btn btn--sm" onClick={() => setLeaving(true)}>Desvincular</button>
            )}
          </div>
        </>
      ) : (
        <form className="conv-token-row" onSubmit={(e) => { e.preventDefault(); void send({ acao: "vincular", merchantId }, "Loja vinculada."); }}>
          <label className="field">
            <span>ID da loja no iFood (merchantId)</span>
            <input className="input" autoComplete="off" spellCheck={false} value={merchantId} onChange={(e) => setMerchantId(e.target.value)} disabled={!credentials} />
          </label>
          <button type="submit" className="btn btn--primary" disabled={!credentials || busy || !merchantId.trim()}>{busy ? "Conferindo…" : "Vincular"}</button>
        </form>
      )}
      {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      {msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}

      <p className="muted"><strong>Código PDV:</strong> em cada item do cardápio do iFood, cadastre no campo “código PDV” o código do produto do Fornum (aparece em Cardápio, ao abrir o produto). Sem ele, o pedido entra do mesmo jeito, com o item marcado como “sem vínculo”.</p>

      {errors.length > 0 && (
        <>
          <div className="conv-list-head">
            <strong>Últimos eventos com erro</strong>
            <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send({ acao: "reprocessar" }, "Eventos processados de novo.")}>Reprocessar</button>
          </div>
          <ul className="conv-list">
            {errors.map((e) => (
              <li key={e.id}>
                <span><strong>{e.code}</strong> <span className="muted">pedido {e.orderId?.slice(0, 8) ?? "sem número"}</span></span>
                <span className="tag tag--alert">{e.attempts} {e.attempts === 1 ? "tentativa" : "tentativas"}</span>
                <small className="muted num">{when(e.at)}</small>
                <small className="field-error conv-err">{e.error}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
