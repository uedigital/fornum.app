"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ConversionRow, Platform } from "@/lib/data/conversions";
import { Card } from "./card";

const NAME: Record<Platform, string> = { meta: "Meta", tiktok: "TikTok" };
const STATUS: Record<string, { label: string; cls: string }> = {
  enviado: { label: "Enviado", cls: "tag--ok" },
  pendente: { label: "Na fila", cls: "" },
  erro: { label: "Erro", cls: "tag--alert" },
  descartado: { label: "Descartado", cls: "" },
};
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function TokenField({ platform, configured, pixelSet, help }: { platform: Platform; configured: boolean; pixelSet: boolean; help: string }) {
  const router = useRouter();
  const [on, setOn] = useState(configured);
  const [editing, setEditing] = useState(!configured);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const send = async (token: string | null) => {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/conversoes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plataforma: platform, token }) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      setOn(token !== null);
      setEditing(token === null);
      setValue("");
      setMsg({ ok: token ? "Token guardado no Supabase, criptografado. Ele não aparece mais aqui." : "Token apagado. As compras param de ir pelo servidor." });
      router.refresh();
    } catch (e) {
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="conv-token">
      <div className="conv-token-head">
        <strong>{platform === "meta" ? "API de Conversões do Meta" : "Events API do TikTok"}</strong>
        {on ? <span className="tag tag--ok">Token guardado</span> : <span className="tag">Sem token</span>}
        {!pixelSet && <span className="tag tag--alert">Falta o pixel</span>}
      </div>
      <small className="muted">{help}</small>
      {editing ? (
        <div className="conv-token-row">
          <label className="field">
            <span className="sr-only">Token de acesso</span>
            <input className="input" type="password" autoComplete="off" spellCheck={false} placeholder="Cole o token de acesso" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <button type="button" className="btn btn--primary btn--sm" disabled={busy || value.trim().length < 20} onClick={() => send(value)}>{busy ? "Salvando…" : "Guardar token"}</button>
          {on && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)}>Cancelar</button>}
        </div>
      ) : (
        <div className="conv-token-row">
          <button type="button" className="btn btn--sm" onClick={() => setEditing(true)}>Trocar token</button>
          <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => send(null)}>Apagar token</button>
        </div>
      )}
      {msg.ok && <span className="field-ok" role="status">{msg.ok}</span>}
      {msg.erro && <span className="field-error" role="alert">{msg.erro}</span>}
    </div>
  );
}

export interface ConversionsData {
  meta: boolean;
  tiktok: boolean;
  rows: ConversionRow[] | null;
  retry: { on: boolean; why?: string };
  place: "vault" | "tabela" | "sem_banco";
}

export function ConversionsPanel({ meta, tiktok, metaPixel, tiktokPixel, rows, retry, place, children }: ConversionsData & { metaPixel: boolean; tiktokPixel: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const flush = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/configuracoes/conversoes", { method: "POST" });
      const b = (await res.json().catch(() => ({}))) as { sent?: number; failed?: number; erro?: string };
      setMsg(res.ok ? `${b.sent ?? 0} enviada(s), ${b.failed ?? 0} com erro.` : b.erro ?? "Não deu para reenviar.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Envio pelo servidor (API de Conversões)" brands={["meta", "tiktok"]} state={(meta && metaPixel) || (tiktok && tiktokPixel) ? "ok" : "falta"}>
      <p className="muted">Além do pixel no navegador, cada compra confirmada vai do servidor direto para o Meta e o TikTok, com e-mail, telefone e nome do cliente criptografados (hash). Assim a venda conta mesmo com bloqueador de anúncio ou no iPhone. O pixel e o servidor mandam o mesmo código do pedido, e a plataforma conta uma vez só. Só vão as compras de quem aceitou os cookies no aviso do cardápio.</p>
      <TokenField platform="meta" configured={meta} pixelSet={metaPixel} help="Gerenciador de Eventos, seu conjunto de dados, Configurações, API de Conversões: Gerar token de acesso." />
      <TokenField platform="tiktok" configured={tiktok} pixelSet={tiktokPixel} help="TikTok Ads, Ferramentas, Eventos, seu pixel, Configurações: Gerar token de acesso (Events API)." />
      <dl className="kv-list">
        <dt>Onde os tokens ficam</dt>
        <dd>{place === "vault" ? "Supabase Vault (criptografado)" : place === "tabela" ? "Banco do Fornum, criptografado" : "Sem banco de dados ligado"}</dd>
        <dt>Reenvio automático</dt>
        <dd>{retry.on ? <span className="tag tag--ok">Ligado no Supabase, a cada minuto</span> : <span className="tag">Desligado: {retry.why}. O quadro de pedidos aberto reenvia no lugar.</span>}</dd>
      </dl>
      <div className="conv-list-head">
        <strong>Últimos envios</strong>
        <button type="button" className="btn btn--sm" disabled={busy} onClick={flush}>{busy ? "Enviando…" : "Reenviar pendentes e com erro"}</button>
      </div>
      {msg && <span className="field-ok" role="status">{msg}</span>}
      {!rows || rows.length === 0 ? (
        <p className="muted">Nenhuma compra enviada ainda.</p>
      ) : (
        <ul className="conv-list">
          {rows.map((r) => (
            <li key={r.platform + r.eventId}>
              <span><strong>{NAME[r.platform]}</strong> <span className="num">pedido {r.eventId}</span></span>
              <span className={`tag ${STATUS[r.status]?.cls ?? ""}`}>{STATUS[r.status]?.label ?? r.status}</span>
              <small className="muted num">{when(r.sentAt ?? r.at)}{r.attempts > 1 ? `, ${r.attempts} tentativas` : ""}</small>
              {r.error && r.status !== "enviado" && <small className="field-error conv-err">{r.error}</small>}
            </li>
          ))}
        </ul>
      )}
      {children}
    </Card>
  );
}
