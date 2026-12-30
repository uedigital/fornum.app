"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/money";
import type { TemplateRow } from "@/lib/whatsapp/templates";
import { MARKETING_CENTS, type CampaignRow } from "@/lib/whatsapp/types";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const T_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: "Aprovado", cls: "tag--ok" }, PENDING: { label: "Em análise na Meta", cls: "tag--muted" }, REJECTED: { label: "Recusado", cls: "tag--alert" },
  PAUSED: { label: "Pausado pela Meta", cls: "tag--alert" }, DISABLED: { label: "Desativado pela Meta", cls: "tag--alert" },
};
const C_STATUS: Record<CampaignRow["status"], { label: string; cls: string }> = {
  agendada: { label: "Agendada", cls: "tag--accent" }, enviando: { label: "Enviando", cls: "tag--muted" }, enviada: { label: "Enviada", cls: "tag--ok" }, cancelada: { label: "Cancelada", cls: "tag--muted" },
};

async function post(body: object) {
  const res = await fetch("/api/configuracoes/whatsapp/campanhas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const b = (await res.json().catch(() => ({}))) as { erro?: string; total?: number };
  if (!res.ok) throw new Error(b.erro ?? "Não deu para concluir.");
  return b;
}

export function Campaigns({ templates, campaigns, tags }: { templates: TemplateRow[]; campaigns: CampaignRow[]; tags: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ at?: "modelo" | "campanha"; ok?: string; erro?: string }>({});
  const [tpl, setTpl] = useState({ nome: "", texto: "", botao: "Ver o cardápio" });
  const [name, setName] = useState("");
  const [model, setModel] = useState("");
  const [filter, setFilter] = useState("todos");
  const [days, setDays] = useState("30");
  const [tag, setTag] = useState(tags[0] ?? "");
  const [later, setLater] = useState(false);
  const [at, setAt] = useState("");
  const [count, setCount] = useState<{ key: string; total: number } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const approved = templates.filter((t) => t.status === "APPROVED");
  const chosen = approved.find((t) => t.name === model) ?? approved[0] ?? null;
  const key = `${filter}:${days}:${tag}`;
  const total = count?.key === key ? count.total : null;

  useEffect(() => {
    let stop = false;
    post({ acao: "publico", publico: filter, dias: Number(days), etiqueta: tag })
      .then((b) => { if (!stop) setCount({ key: `${filter}:${days}:${tag}`, total: b.total ?? 0 }); })
      .catch(() => undefined);
    return () => { stop = true; };
  }, [filter, days, tag, campaigns]);

  // acompanha o envio sem precisar recarregar
  const sending = campaigns.some((c) => c.status === "enviando");
  useEffect(() => {
    if (!sending) return;
    const id = window.setInterval(() => router.refresh(), 5000);
    return () => window.clearInterval(id);
  }, [sending, router]);

  const send = async (where: "modelo" | "campanha", body: object, ok: string, done?: () => void) => {
    setBusy(true);
    setMsg({});
    try {
      await post(body);
      setMsg({ at: where, ok });
      done?.();
      router.refresh();
    } catch (e) {
      setMsg({ at: where, erro: e instanceof Error ? e.message : "Não deu para concluir." });
    } finally {
      setBusy(false);
    }
  };
  const note = (where: "modelo" | "campanha") => msg.at === where && (
    <>
      {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      {msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}
    </>
  );
  const people = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

  return (
    <div className="camp">
      <section className="panel settings-section" aria-labelledby="modelos-t">
        <div className="conv-list-head">
          <h2 id="modelos-t">Modelos de mensagem</h2>
          <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send("modelo", { acao: "atualizar" }, "Situação conferida na Meta.")}>Atualizar aprovação</button>
        </div>
        {templates.length === 0 ? <p className="muted">Nenhum modelo ainda. A Meta precisa aprovar o texto antes do envio.</p> : (
          <ul className="wa-notices">
            {templates.map((t) => {
              const st = T_STATUS[t.status] ?? { label: t.status, cls: "tag--muted" };
              return (
                <li key={t.name}>
                  <strong>{t.label}</strong>
                  <span className={`tag ${st.cls}`}>{st.label}</span>
                  <small className="muted">{t.body}{t.button_text ? ` [Botão: ${t.button_text}]` : ""}</small>
                  {t.reason && <small className="field-error">Motivo da Meta: {t.reason}</small>}
                </li>
              );
            })}
          </ul>
        )}
        <form className="camp-form" onSubmit={(e) => { e.preventDefault(); void send("modelo", { acao: "modelo", ...tpl }, "Modelo enviado para aprovação da Meta.", () => setTpl({ nome: "", texto: "", botao: "Ver o cardápio" })); }}>
          <label className="field">
            <span>Nome do modelo</span>
            <input className="input" value={tpl.nome} maxLength={60} placeholder="Ex.: Promoção de terça" onChange={(e) => setTpl({ ...tpl, nome: e.target.value })} />
          </label>
          <label className="field">
            <span>Texto (use {"{{1}}"} para o nome do cliente)</span>
            <textarea className="input" rows={4} value={tpl.texto} maxLength={900} onChange={(e) => setTpl({ ...tpl, texto: e.target.value })} />
            <small className="muted">O rodapé “Responda SAIR para não receber mais.” vai junto.</small>
          </label>
          <label className="field">
            <span>Botão com link do cardápio (opcional)</span>
            <input className="input" value={tpl.botao} maxLength={25} placeholder="Deixe vazio para não ter botão" onChange={(e) => setTpl({ ...tpl, botao: e.target.value })} />
          </label>
          <div><button type="submit" className="btn" disabled={busy || !tpl.nome.trim() || !tpl.texto.trim()}>Enviar para aprovação</button></div>
          {note("modelo")}
        </form>
      </section>

      <section className="panel settings-section" aria-labelledby="nova-t">
        <h2 id="nova-t">Nova campanha</h2>
        {!chosen ? <p className="muted">Quando um modelo for aprovado, a campanha é criada aqui.</p> : (
          <form className="camp-form" onSubmit={(e) => { e.preventDefault(); setMsg({}); setConfirming(true); }} onChange={() => setConfirming(false)}>
            <label className="field">
              <span>Nome da campanha</span>
              <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              <span>Modelo aprovado</span>
              <select className="input" value={chosen.name} onChange={(e) => setModel(e.target.value)}>
                {approved.map((t) => <option key={t.name} value={t.name}>{t.label}</option>)}
              </select>
              <small className="muted">{chosen.body}</small>
            </label>
            <label className="field">
              <span>Público</span>
              <select className="input" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="todos">Todos que aceitam promoções</option>
                <option value="sem_pedir">Sem pedir há X dias</option>
                <option value="pediram">Pediram nos últimos X dias</option>
                {tags.length > 0 && <option value="etiqueta">Com uma etiqueta</option>}
              </select>
            </label>
            {filter === "etiqueta" && (
              <label className="field">
                <span>Etiqueta</span>
                <select className="input" value={tag} onChange={(e) => setTag(e.target.value)}>
                  {tags.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <small className="muted">Só recebe quem tem a etiqueta e aceitou promoções.</small>
              </label>
            )}
            {(filter === "sem_pedir" || filter === "pediram") && (
              <label className="field">
                <span>Dias</span>
                <input className="input num" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
              </label>
            )}
            <fieldset className="camp-when">
              <legend>Quando enviar</legend>
              <label className="check"><input type="radio" name="quando" checked={!later} onChange={() => setLater(false)} /><span>Agora</span></label>
              <label className="check"><input type="radio" name="quando" checked={later} onChange={() => setLater(true)} /><span>Agendar</span></label>
              {later && <input className="input" type="datetime-local" aria-label="Data e hora do envio" value={at} onChange={(e) => setAt(e.target.value)} />}
            </fieldset>
            <p className="notice" role="status" data-testid="estimativa">
              {total === null ? "Contando o público…" : (
                <span><strong className="num">{people(total)}</strong>. Custo estimado: <strong className="num">{money(total * MARKETING_CENTS)}</strong> (cerca de {money(MARKETING_CENTS)} por mensagem entregue). É uma estimativa: quem cobra é a Meta.</span>
              )}
            </p>
            {confirming && total ? (
              <div className="conv-token-row">
                <span>{later ? "Agendar" : "Enviar agora"} para {people(total)}?</span>
                <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void send(
                  "campanha",
                  { acao: "campanha", nome: name, modelo: chosen.name, publico: filter, dias: Number(days), etiqueta: tag, quando: later ? new Date(at).toISOString() : null },
                  later ? "Campanha agendada." : "Campanha na fila de envio.",
                  () => { setConfirming(false); setName(""); },
                )}>Confirmar</button>
                <button type="button" className="btn btn--ghost" onClick={() => setConfirming(false)}>Cancelar</button>
              </div>
            ) : (
              <div><button type="submit" className="btn btn--primary" disabled={!total || (later && !at)}>Revisar envio</button></div>
            )}
            {note("campanha")}
          </form>
        )}
      </section>

      <section className="panel settings-section camp-wide" aria-labelledby="envios-t">
        <h2 id="envios-t">Campanhas enviadas e agendadas</h2>
        {campaigns.length === 0 ? <p className="muted">Nenhuma campanha ainda.</p> : (
          <ul className="camp-list">
            {campaigns.map((c) => (
              <li key={c.id}>
                <div className="conv-list-head">
                  <span><strong>{c.name}</strong> <span className={`tag ${C_STATUS[c.status].cls}`}>{C_STATUS[c.status].label}</span></span>
                  {c.status === "agendada" && <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={() => void send("campanha", { acao: "cancelar", id: c.id }, "Campanha cancelada.")}>Cancelar envio</button>}
                </div>
                <small className="muted">{c.audience}. {when(c.at)}. {people(c.total)}.</small>
                <p className="camp-stats num">
                  <span>Enviadas <strong>{c.sent}</strong></span>
                  <span>Entregues <strong>{c.delivered}</strong></span>
                  <span>Lidas <strong>{c.read}</strong></span>
                  <span>Com erro <strong>{c.errors}</strong></span>
                  {c.pending > 0 && <span>Na fila <strong>{c.pending}</strong></span>}
                  {c.skipped > 0 && <span>Não enviadas <strong>{c.skipped}</strong></span>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
