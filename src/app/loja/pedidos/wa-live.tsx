"use client";

// Conversas do WhatsApp (API oficial) no painel ao lado do quadro. Atualiza por consulta a cada 5 s.

import { useCallback, useEffect, useRef, useState } from "react";
import { money } from "@/lib/money";
import { TEST_WINDOW, WINDOW_CLOSED, type Inbox, type InboxMessage, type InboxThread } from "@/lib/whatsapp/types";

export function useInbox(on: boolean, initiallyConnected: boolean, initialOpen: number | null = null) {
  const [data, setData] = useState<Inbox>({ connected: initiallyConnected });
  const [open, setOpen] = useState<number | null>(initialOpen);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    if (!on) return;
    const mine = ++seq.current;
    try {
      const res = await fetch(`/api/conversas${open ? `?id=${open}` : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as Inbox;
      // resposta velha chegando depois da nova não volta a tela
      if (mine === seq.current) setData(next);
      if (next.thread?.contact.unread && document.visibilityState === "visible") {
        void fetch("/api/conversas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "lida", id: next.thread.contact.id }) });
      }
    } catch { /* sem rede: tenta de novo */ }
  }, [on, open]);
  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const id = window.setInterval(() => void refresh(), 5000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [refresh]);
  const unread = data.contacts?.reduce((n, c) => n + (c.id === open ? 0 : c.unread), 0) ?? 0;
  // conversas que o atendente passou para uma pessoa
  const needs = data.contacts?.filter((c) => c.needs).map((c) => c.id);
  return { test: data.test, needs, renew: data.renew, connected: data.connected, phone: data.phone, contacts: data.contacts, thread: data.thread?.contact.id === open ? data.thread : null, open, setOpen, refresh, unread };
}
export type InboxState = ReturnType<typeof useInbox>;

const TZ = "America/Sao_Paulo";
const hour = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const short = (iso: string) => (day(iso) === day(new Date().toISOString()) ? hour(iso) : day(iso));
const SENT: Record<string, string> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "não entregue" };
const MEDIA: Record<string, string> = { image: "Imagem", audio: "Áudio", video: "Vídeo", document: "Documento", sticker: "Figurinha", media_placeholder: "Mídia", contacts: "Contato", unsupported: "Mensagem sem suporte na API" };
const ORDER: Record<string, string> = { analise: "Em análise", preparo: "Em preparo", pronto: "Pronto", entrega: "Em entrega", finalizado: "Finalizado", cancelado: "Cancelado" };

export function LiveChats({ inbox }: { inbox: InboxState }) {
  const { contacts, open, thread, setOpen } = inbox;
  if (open) {
    return thread ? <Thread key={thread.contact.id} thread={thread} inbox={inbox} /> : (
      <div className="live">
        <div className="live-bar"><button type="button" className="btn btn--sm" onClick={() => setOpen(null)}>Voltar</button></div>
        <p className="empty">Abrindo a conversa…</p>
      </div>
    );
  }
  return (
    <div className="live">
      {!contacts ? <p className="empty">Carregando conversas…</p> : contacts.length === 0 ? (
        <p className="empty">Nenhuma conversa ainda. As mensagens novas aparecem aqui.</p>
      ) : (
        <ul className="live-list" aria-label="Conversas">
          {contacts.map((c) => (
            <li key={c.id}>
              <button type="button" className={`ct${c.unread ? " ct--unread" : ""}${c.needs ? " ct--needs" : ""}`} onClick={() => setOpen(c.id)}>
                <span className="ct-top">
                  <strong>{c.name}</strong>
                  <span className="num">{short(c.at)}</span>
                </span>
                <span className="ct-prev">
                  <span>{c.preview}</span>
                  {c.unread > 0 && <span className="ct-badge num" aria-label={`${c.unread} não lidas`}>{c.unread}</span>}
                </span>
                {c.needs && <span className="tag tag--alert">Precisa de atendimento</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Bubble({ m, previous }: { m: InboxMessage; previous?: InboxMessage }) {
  return (
    <div className={`bubble-row bubble-row--${m.out ? "out" : "in"}`}>
      {(!previous || day(previous.at) !== day(m.at)) && <span className="live-day num">{day(m.at)}</span>}
      <div className={`bubble bubble--${m.out ? "out" : "in"}`}>
        {m.source === "celular" && <span className="bubble-auto">pelo celular</span>}
        {m.source === "atendente" && <span className="bubble-auto">atendente automático</span>}
        {m.order && <span className="bubble-auto">Aviso do pedido {m.order}</span>}
        {MEDIA[m.type] && <span className="muted">{MEDIA[m.type]} (veja no celular)</span>}
        {m.text}
        <span className="bubble-time num">{hour(m.at)}{m.out && m.status && SENT[m.status] ? `, ${SENT[m.status]}` : ""}</span>
      </div>
      {m.status === "failed" && m.error && <small className="field-error">{m.error}</small>}
    </div>
  );
}

function Thread({ thread, inbox }: { thread: InboxThread; inbox: InboxState }) {
  const { contact, customer, messages } = thread;
  const [view, setView] = useState<"mensagens" | "cadastro">("mensagens");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lastId, view]);

  const post = async (body: object) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/conversas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: contact.id, ...body }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu para concluir.");
      await inbox.refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu para concluir.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    if (await post({ acao: "enviar", texto: text })) setDraft("");
  };

  // número de teste fora da janela de 24 h (aqui, na resposta do servidor ou no aviso de entrega da Meta)
  const needsHello = !!inbox.test && (!thread.windowOpen || error === TEST_WINDOW || !!messages[messages.length - 1]?.error?.includes("131047"));

  return (
    <div className="live">
      <div className="live-bar">
        <button type="button" className="btn btn--sm" onClick={() => inbox.setOpen(null)}>Voltar</button>
        <strong>{contact.name}</strong>
        <div className="seg" role="tablist" aria-label={`Conversa com ${contact.name}`}>
          <button type="button" role="tab" className="btn btn--sm btn--ghost" aria-selected={view === "mensagens"} aria-pressed={view === "mensagens"} onClick={() => setView("mensagens")}>Mensagens</button>
          <button type="button" role="tab" className="btn btn--sm btn--ghost" aria-selected={view === "cadastro"} aria-pressed={view === "cadastro"} onClick={() => setView("cadastro")}>Cadastro</button>
        </div>
      </div>
      {thread.canRegister && (
        <div className="live-bar">
          <span className="muted num">Sem cadastro, {contact.phone}</span>
          <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void post({ acao: "cadastrar" })}>Cadastrar cliente</button>
        </div>
      )}

      {contact.needs && (
        <div className="live-bar live-needs" role="status">
          <span><strong>Precisa de atendimento:</strong> {contact.reason}</span>
          <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void post({ acao: "resolver" })}>Marcar como resolvida</button>
        </div>
      )}

      {view === "cadastro" ? (
        <div className="wa-detail">
          <dl className="kv">
            <dt>Nome</dt>
            <dd>{customer?.name ?? contact.name}</dd>
            <dt>Telefone</dt>
            <dd className="num">{customer?.phone ?? contact.phone}</dd>
            <dt>Promoções</dt>
            <dd>{thread.optedOut ? "Pediu para sair" : customer?.marketingOptIn ? "Aceita" : "Não aceita"}</dd>
          </dl>
          <section>
            <h3>Pedidos recentes</h3>
            {!customer?.orders.length ? <p className="muted">Nenhum pedido no Fornum.</p> : (
              <ul className="addr-list">
                {customer.orders.map((o) => (
                  <li key={o.code}>
                    <strong>{o.code}, {money(o.totalCents)}</strong>
                    <span>{day(o.at)}, {ORDER[o.status] ?? o.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="wa-log" role="log" aria-label={`Mensagens com ${contact.name}`} ref={log}>
            {messages.map((m, i) => <Bubble key={m.id} m={m} previous={messages[i - 1]} />)}
          </div>
          {thread.windowOpen ? (
            <form className="wa-compose" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <label className="sr-only" htmlFor="wa-resposta">Resposta para {contact.name}</label>
              <textarea id="wa-resposta" className="input" rows={2} maxLength={4096} placeholder="Escreva a resposta" value={draft} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }} />
              <button type="submit" className="btn btn--primary" disabled={busy || !draft.trim()}>Enviar</button>
            </form>
          ) : (
            <p className="live-closed">{inbox.test ? TEST_WINDOW : WINDOW_CLOSED}</p>
          )}
        </>
      )}
      {needsHello && view === "mensagens" && (
        <div className="live-bar">
          <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void post({ acao: "hello" })}>Enviar hello_world</button>
        </div>
      )}
      {error && <p className="field-error live-error" role="alert">{error}</p>}
    </div>
  );
}
