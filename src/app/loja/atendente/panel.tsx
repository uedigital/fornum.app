"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AtendenteConfig, Exemplo, Resposta } from "@/lib/atendente/config";
import type { Conversa, MensagemGravada, Numeros } from "@/lib/atendente/dados";
import { SERVICE_FREE_PER_MONTH } from "@/lib/whatsapp/types";

interface Props {
  admin: boolean;
  hasKey: boolean;
  model: string;
  config: AtendenteConfig;
  respostas: Resposta[];
  exemplos: Exemplo[];
  numbers: Numeros | null;
}

async function call(method: "GET" | "PUT" | "POST", body?: object, query = "") {
  const res = await fetch(`/api/atendente${query}`, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b.erro ?? "Não deu certo. Tente de novo.");
  return b;
}
const message = (e: unknown) => (e instanceof Error ? e.message : "Não deu certo. Tente de novo.");
const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

type Tab = "simulador" | "respostas" | "historico" | "ajustes";

export function Panel(p: Props) {
  const [tab, setTab] = useState<Tab>(p.admin ? "simulador" : "historico");
  const [config, setConfig] = useState(p.config);
  const [respostas, setRespostas] = useState(p.respostas);
  const [exemplos, setExemplos] = useState(p.exemplos);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const toggle = async () => {
    setError(null);
    try {
      const r = await call("PUT", { config: { ...config, ligado: !config.ligado } });
      setConfig(r.config);
    } catch (e) {
      setError(message(e));
    }
  };
  const tabs: [Tab, string][] = p.admin ? [["simulador", "Simulador"], ["respostas", "Respostas típicas"], ["historico", "Histórico"], ["ajustes", "Ajustes"]] : [["historico", "Histórico"]];
  const n = p.numbers;

  return (
    <>
      {!p.hasKey && (
        <p className="notice notice--alert" role="status">
          O atendente está desligado: falta a chave ANTHROPIC_API_KEY no servidor do Fornum. Dá para preencher as respostas e os ajustes, e ele começa a responder quando a chave for cadastrada.
        </p>
      )}
      {p.admin && (
        <div className="at-top">
          <button type="button" className="switch" role="switch" aria-checked={config.ligado} onClick={toggle}>
            <span className="switch-track"><span className="switch-knob" /></span>
            {config.ligado ? "Atendente ligado" : "Atendente desligado"}
          </button>
          <span className="muted at-small">Vale para o WhatsApp da loja. O simulador funciona mesmo desligado.</span>
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      {n && (
        <section aria-label="Números do mês">
          <dl className="at-numbers">
            <div><dt>Conversas atendidas</dt><dd>{n.conversas}</dd></div>
            <div><dt>Passadas para pessoa</dt><dd>{n.passadas}</dd></div>
            <div><dt>Links de sacola enviados</dt><dd>{n.links}</dd></div>
            <div><dt>Pedidos vindos dos links</dt><dd>{n.pedidos}</dd></div>
            <div><dt>Custo estimado do mês</dt><dd>{usd(n.custoUsd + n.wa.custoUsd)}</dd></div>
          </dl>
          <p className="muted at-small">Neste mês, no WhatsApp. Testes no simulador ({n.testes}) entram só no custo. Modelo: {p.model}.</p>
          <p className="muted at-small">
            Custo: IA {usd(n.custoUsd)} mais WhatsApp {usd(n.wa.custoUsd)} ({n.wa.enviadas} mensagens do atendente, {n.wa.acima} acima da franquia de {SERVICE_FREE_PER_MONTH.toLocaleString("pt-BR")} por mês do número).
            É uma estimativa: quem cobra é a Meta e a Anthropic, e os preços podem mudar.
          </p>
        </section>
      )}
      <div className="seg at-tabs" role="group" aria-label="Partes do atendente">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" className="btn btn--sm" aria-pressed={tab === id} onClick={() => { setTab(id); if (id === "historico") router.refresh(); }}>{label}</button>
        ))}
      </div>
      {tab === "simulador" && <Simulator hasKey={p.hasKey} />}
      {tab === "respostas" && <Answers list={respostas} setList={setRespostas} examples={exemplos} setExamples={setExemplos} />}
      {tab === "historico" && <History admin={p.admin} onAnswers={setRespostas} onExamples={setExemplos} />}
      {tab === "ajustes" && <Settings config={config} onSaved={setConfig} />}
    </>
  );
}

/** Texto com os links clicáveis. */
function Rich({ text }: { text: string }) {
  return (
    <span className="at-text">
      {text.split(/(https?:\/\/[^\s]+)/g).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer">{t}</a> : t))}
    </span>
  );
}

const TOOL: Record<string, string> = {
  buscar_no_cardapio: "Buscou no cardápio",
  info_da_loja: "Consultou a loja",
  taxa_de_entrega: "Calculou a entrega",
  montar_sacola: "Montou a sacola",
  pedidos_do_cliente: "Consultou pedidos",
  chamar_atendente: "Chamou uma pessoa",
};

const WHO = { cliente: "Cliente", agente: "Atendente", loja: "Loja" };

function Log({ list, actions }: { list: MensagemGravada[]; actions?: (m: MensagemGravada) => React.ReactNode }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [list.length]);
  return (
    <div className="wa-log at-log" aria-live="polite">
      {list.map((m) => (
        <div key={m.id} className={`bubble ${m.de === "cliente" ? "bubble--in" : "bubble--out"}`}>
          <span className="bubble-auto">{WHO[m.de]}</span>
          <Rich text={m.texto} />
          {m.ferramentas && m.ferramentas.length > 0 && (
            <details className="at-tools">
              <summary>{m.ferramentas.map((f) => TOOL[f.nome] ?? f.nome).join(", ")}</summary>
              {m.ferramentas.map((f, i) => (
                <pre key={i}>{`${f.nome} ${JSON.stringify(f.entrada)}\n${JSON.stringify(f.resultado, null, 1)}`}</pre>
              ))}
            </details>
          )}
          <span className="bubble-time">{when(m.em)}</span>
          {m.de === "agente" && actions?.(m)}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

const newChat = () => `sim-${Math.random().toString(36).slice(2, 12).padEnd(6, "0")}`;

function Simulator({ hasKey }: { hasKey: boolean }) {
  const [chat, setChat] = useState("");
  const [list, setList] = useState<MensagemGravada[]>([]);
  const [text, setText] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    const id = chat || newChat();
    setChat(id);
    setBusy(true);
    setError(null);
    try {
      const r = await call("POST", { acao: "simular", conversa: id, texto: text, telefone: phone });
      setList(r.historico);
      if (r.handoff) setHandoff(r.handoff.motivo);
      setText("");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel at-panel" aria-labelledby="sim-t">
      <div className="at-head">
        <h2 id="sim-t">Simulador</h2>
        <button type="button" className="btn btn--sm" disabled={!list.length || busy} onClick={() => { setChat(""); setList([]); setHandoff(null); setError(null); }}>Nova conversa</button>
      </div>
      <p className="muted at-small">Escreva como um cliente. Nada é enviado pelo WhatsApp. Os links gerados são de verdade e valem 24 horas.</p>
      <label className="field at-phone">
        <span>Telefone de teste, para consultar pedidos (opcional)</span>
        <input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="DDD e número" disabled={list.length > 0} />
      </label>
      {list.length > 0 && <Log list={list} />}
      {handoff && <p className="notice" role="status"><span><strong>Precisa de atendimento:</strong> {handoff}. O atendente fica em silêncio nesta conversa até alguém da loja resolver. Para testar de novo, toque em Nova conversa.</span></p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <form className="at-compose" onSubmit={send}>
        <label className="sr-only" htmlFor="sim-msg">Mensagem do cliente</label>
        <input id="sim-msg" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: quero uma calabresa e uma coca" maxLength={1500} disabled={!hasKey} />
        <button type="submit" className="btn btn--primary" disabled={!hasKey || busy || !text.trim()} aria-busy={busy}>{busy ? "Respondendo…" : "Enviar"}</button>
      </form>
    </section>
  );
}

function Answers({ list, setList, examples, setExamples }: { list: Resposta[]; setList: (l: Resposta[]) => void; examples: Exemplo[]; setExamples: (l: Exemplo[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const edit = (id: string, patch: Partial<Resposta>) => { setMsg({}); setList(list.map((r) => (r.id === id ? { ...r, ...patch } : r))); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg({});
    try {
      const r = await call("PUT", { respostas: list });
      setList(r.respostas);
      setMsg({ ok: "Respostas salvas." });
    } catch (err) {
      setMsg({ erro: message(err) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    try {
      setExamples((await call("POST", { acao: "removerExemplo", id })).exemplos);
    } catch (err) {
      setMsg({ erro: message(err) });
    }
  };
  return (
    <>
      <form className="panel at-panel" onSubmit={save} aria-labelledby="resp-t">
        <h2 id="resp-t">Respostas típicas</h2>
        <p className="muted at-small">O atendente usa só o que estiver respondido. Pergunta sem resposta fica de fora, e ele chama alguém da loja.</p>
        <ul className="at-list">
          {list.map((r, i) => (
            <li key={r.id} className="at-qa">
              <label className="field">
                <span>Pergunta {i + 1}</span>
                <input className="input" value={r.pergunta} maxLength={200} onChange={(e) => edit(r.id, { pergunta: e.target.value })} />
              </label>
              <label className="field">
                <span>Resposta da loja</span>
                <textarea className="input" value={r.resposta} maxLength={800} rows={2} onChange={(e) => edit(r.id, { resposta: e.target.value })} />
              </label>
              <button type="button" className="link-btn" onClick={() => setList(list.filter((x) => x.id !== r.id))} aria-label={`Apagar a pergunta ${i + 1}`}>Apagar</button>
            </li>
          ))}
        </ul>
        <div className="at-actions">
          <button type="button" className="btn" onClick={() => setList([...list, { id: `n${Date.now()}`, pergunta: "", resposta: "" }])}>Nova pergunta</button>
          <button type="submit" className="btn btn--primary" disabled={busy} aria-busy={busy}>{busy ? "Salvando…" : "Salvar respostas"}</button>
          {msg.ok && <span className="field-ok" role="status">{msg.ok}</span>}
          {msg.erro && <span className="field-error" role="alert">{msg.erro}</span>}
        </div>
      </form>
      <section className="panel at-panel" aria-labelledby="ex-t">
        <h2 id="ex-t">Exemplos marcados</h2>
        {examples.length === 0 ? (
          <p className="muted at-small">Nenhum ainda. No Histórico, toque em Usar como exemplo numa boa resposta.</p>
        ) : (
          <ul className="at-list">
            {examples.map((x) => (
              <li key={x.id} className="at-qa">
                <span className="at-text"><strong>Cliente:</strong> {x.cliente}</span>
                <span className="at-text"><strong>Atendente:</strong> {x.resposta}</span>
                <button type="button" className="link-btn" onClick={() => remove(x.id)}>Tirar dos exemplos</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function History({ admin, onAnswers, onExamples }: { admin: boolean; onAnswers: (l: Resposta[]) => void; onExamples: (l: Exemplo[]) => void }) {
  const [search, setSearch] = useState("");
  const [only, setOnly] = useState(false);
  const [list, setList] = useState<Conversa[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [msgs, setMsgs] = useState<MensagemGravada[]>([]);
  const [fixing, setFixing] = useState<number | null>(null);
  const [fix, setFix] = useState("");
  const [note, setNote] = useState<{ ok?: string; erro?: string }>({});

  const load = useCallback(async () => {
    try {
      const r = await call("GET", undefined, `?busca=${encodeURIComponent(search)}${only ? "&precisa=1" : ""}`);
      setList(r.conversas);
    } catch (e) {
      setNote({ erro: message(e) });
    }
  }, [search, only]);
  useEffect(() => {
    const id = window.setTimeout(load, 250);
    const poll = window.setInterval(load, 15_000);
    return () => { window.clearTimeout(id); window.clearInterval(poll); };
  }, [load]);

  const show = async (id: number) => {
    setOpen(id);
    setMsgs([]);
    setFixing(null);
    setNote({});
    try {
      setMsgs((await call("GET", undefined, `?conversa=${id}`)).mensagens);
    } catch (e) {
      setNote({ erro: message(e) });
    }
  };
  const act = async (body: object, ok: string) => {
    setNote({});
    try {
      const r = await call("POST", body);
      if (r.respostas) onAnswers(r.respostas);
      if (r.exemplos) onExamples(r.exemplos);
      setNote({ ok });
      setFixing(null);
      setFix("");
      await load();
    } catch (e) {
      setNote({ erro: message(e) });
    }
  };
  const current = list?.find((c) => c.id === open);

  return (
    <section className="panel at-panel" aria-labelledby="hist-t">
      <h2 id="hist-t">Histórico de conversas</h2>
      <div className="at-filters">
        <label className="field">
          <span className="sr-only">Buscar nas conversas</span>
          <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, telefone ou texto" />
        </label>
        <button type="button" className="btn" aria-pressed={only} onClick={() => setOnly(!only)}>Precisou de atendimento</button>
      </div>
      {note.ok && <span className="field-ok" role="status">{note.ok}</span>}
      {note.erro && <span className="field-error" role="alert">{note.erro}</span>}
      <div className="at-history">
        <ul className="at-contacts">
          {list === null && <li className="muted at-small">Carregando…</li>}
          {list?.length === 0 && <li className="muted at-small">Nenhuma conversa.</li>}
          {list?.map((c) => (
            <li key={c.id}>
              <button type="button" className="ct" aria-current={open === c.id} onClick={() => show(c.id)}>
                <span className="ct-top"><strong>{c.canal === "simulador" ? "Simulador" : c.nome || c.waId}</strong><span>{when(c.ultimaEm)}</span></span>
                <span className="ct-prev"><span>{c.previa}</span></span>
                {c.precisa && <span className="tag tag--alert">Precisa de atendimento</span>}
                {c.pausada && <span className="tag">Loja atendendo</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="at-chat">
          {open === null ? (
            <p className="empty">Escolha uma conversa.</p>
          ) : (
            <>
              {current?.precisa && (
                <div className="notice notice--alert">
                  <span><strong>Precisa de atendimento:</strong> {current.motivo}</span>
                  <button type="button" className="btn btn--sm" onClick={() => act({ acao: "resolver", conversa: open }, "Marcada como resolvida.")}>Marcar como resolvida</button>
                </div>
              )}
              <Log
                list={msgs}
                actions={admin ? (m) => (
                  <>
                    <span className="at-actions">
                      <button type="button" className="link-btn" onClick={() => act({ acao: "exemplo", mensagemId: m.id }, "Guardada como exemplo.")}>Usar como exemplo</button>
                      <button type="button" className="link-btn" onClick={() => { setFixing(m.id); setFix(""); setNote({}); }}>Corrigir</button>
                    </span>
                    {fixing === m.id && (
                      <form className="at-fix" onSubmit={(e) => { e.preventDefault(); void act({ acao: "corrigir", mensagemId: m.id, resposta: fix }, "Correção salva nas respostas típicas."); }}>
                        <label className="field">
                          <span>Qual era a resposta certa?</span>
                          <textarea className="input" value={fix} onChange={(e) => setFix(e.target.value)} maxLength={800} rows={3} required />
                        </label>
                        <span className="at-actions">
                          <button type="submit" className="btn btn--primary btn--sm">Salvar resposta</button>
                          <button type="button" className="btn btn--sm" onClick={() => setFixing(null)}>Cancelar</button>
                        </span>
                      </form>
                    )}
                  </>
                ) : undefined}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Settings({ config, onSaved }: { config: AtendenteConfig; onSaved: (c: AtendenteConfig) => void }) {
  const [c, setC] = useState(config);
  const [hours, setHours] = useState(String(config.silencioHoras));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const set = (patch: Partial<AtendenteConfig>) => { setMsg({}); setC({ ...c, ...patch }); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg({});
    try {
      const r = await call("PUT", { config: { ...c, ligado: config.ligado, silencioHoras: Number(hours.replace(",", ".")) } });
      onSaved(r.config);
      setMsg({ ok: "Ajustes salvos." });
    } catch (err) {
      setMsg({ erro: message(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="panel at-panel at-settings" onSubmit={save} aria-labelledby="aj-t">
      <h2 id="aj-t">Ajustes</h2>
      <label className="field">
        <span>Quando atende</span>
        <select className="input" value={c.quando} onChange={(e) => set({ quando: e.target.value as AtendenteConfig["quando"] })}>
          <option value="sempre">Sempre</option>
          <option value="aberta">Só com a loja aberta (fechada, informa o horário e o link do cardápio)</option>
        </select>
      </label>
      <label className="field">
        <span>Silêncio depois que alguém da loja responde, em horas</span>
        <input className="input" inputMode="decimal" value={hours} onChange={(e) => { setMsg({}); setHours(e.target.value); }} />
      </label>
      <label className="field">
        <span>Tom</span>
        <select className="input" value={c.tom} onChange={(e) => set({ tom: e.target.value as AtendenteConfig["tom"] })}>
          <option value="descontraido">Mais descontraído</option>
          <option value="formal">Mais formal</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={c.emojis} onChange={(e) => set({ emojis: e.target.checked })} />
        <span>Usar emojis (poucos)</span>
      </label>
      <label className="field">
        <span>Mensagem de boas-vindas (opcional)</span>
        <textarea className="input" value={c.boasVindas} maxLength={300} rows={2} onChange={(e) => set({ boasVindas: e.target.value })} />
        <small className="muted">Vai na primeira resposta do dia, depois do aviso de que é o atendente automático.</small>
      </label>
      <div className="at-actions">
        <button type="submit" className="btn btn--primary" disabled={busy} aria-busy={busy}>{busy ? "Salvando…" : "Salvar ajustes"}</button>
        {msg.ok && <span className="field-ok" role="status">{msg.ok}</span>}
        {msg.erro && <span className="field-error" role="alert">{msg.erro}</span>}
      </div>
    </form>
  );
}
