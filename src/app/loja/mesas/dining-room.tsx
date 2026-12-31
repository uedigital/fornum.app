"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconCheck } from "@/components/icons";
import Link from "next/link";
import { useDiningSettings } from "@/lib/store-settings";
import type { MenuDoc } from "@/lib/menu-price";
import { money } from "@/lib/money";
import { ItemPicker, type Line } from "../pedidos/item-picker";
import type { DiningSettings, OrderItem, TableSession } from "@/lib/types";

const sum = (items: { qty: number; unitCents: number }[]) => items.reduce((t, i) => t + i.qty * i.unitCents, 0);
const sessionTotal = (s: TableSession) => s.rounds.reduce((t, r) => t + sum(r.items), 0);
const EVERY_MS = 5_000;

type Send = (body: Record<string, unknown>) => Promise<boolean>;

/** As comandas vivem no banco: a tela relê a cada poucos segundos e ao voltar o foco, e toda ação passa pelo servidor. */
function useTabs() {
  const [tabs, setTabs] = useState<TableSession[] | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // resposta antiga que chega depois de uma mais nova é descartada
  const turn = useRef(0);
  const sending = useRef(false);

  const pull = useCallback(async () => {
    if (document.hidden || sending.current) return;
    const mine = ++turn.current;
    try {
      const res = await fetch("/api/pedidos/mesas", { cache: "no-store" });
      const data = (await res.json()) as { tabs?: TableSession[]; erro?: string };
      if (mine !== turn.current) return;
      if (data.tabs) setTabs(data.tabs);
      setOffline(data.tabs ? null : data.erro === "entre_no_painel" ? "Sua sessão saiu. Entre de novo no painel." : data.erro ?? "Não deu para ler as mesas.");
    } catch {
      if (mine === turn.current) setOffline("Sem conexão. As mesas podem estar desatualizadas.");
    }
  }, []);

  useEffect(() => {
    void pull();
    const id = window.setInterval(pull, EVERY_MS);
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [pull]);

  const send: Send = async (body) => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    const mine = ++turn.current;
    try {
      const res = await fetch("/api/pedidos/mesas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json()) as { tabs?: TableSession[]; erro?: string; aviso?: string };
      if (data.tabs && mine === turn.current) setTabs(data.tabs);
      setNotice(res.ok ? (data.aviso ? { text: data.aviso } : null) : { text: data.erro ?? "Não deu certo. Tente de novo.", error: true });
      return res.ok;
    } catch {
      setNotice({ text: "Sem conexão. Confira a mesa antes de tentar de novo.", error: true });
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return { tabs, offline, notice, busy, send };
}

export function DiningRoom({ settings: initialSettings, menu }: { settings: DiningSettings; menu: MenuDoc }) {
  const settings = useDiningSettings(initialSettings);
  const { tabs, offline, notice, busy, send } = useTabs();
  const sessions = tabs ?? [];
  const [sel, setSel] = useState<number | null>(null);
  const [onlyBusy, setOnlyBusy] = useState(false);
  const [goTo, setGoTo] = useState("");

  const session = sel !== null ? sessions.find((s) => s.table === sel) ?? null : null;
  const occupied = sessions.length;
  // mesa aberta continua na tela mesmo que o número de mesas tenha diminuído
  const numbers = [...new Set([...Array.from({ length: settings.tables }, (_, i) => i + 1), ...sessions.map((s) => s.table)])];

  if (!settings.enabled && occupied === 0)
    return (
      <>
        <div className="page-head"><div><h1>Mesas</h1></div></div>
        <div className="panel empty">
          <p><strong>Consumo local está desligado nesta loja.</strong></p>
          <p>Quem não atende no salão deixa assim. Para usar mesas, ligue em Configurações: o sistema começa com 100 mesas e você ajusta a quantidade.</p>
          <p style={{ marginTop: 12 }}><Link className="btn" href="/loja/configuracoes">Ir para Configurações</Link></p>
        </div>
      </>
    );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mesas</h1>
          <p>Consumo no salão: o garçom abre a mesa, lança os pedidos por rodada e fecha a conta. Cada rodada vai direto para a cozinha.</p>
        </div>
        <div className="page-actions">
          <span className="status-pill">{occupied} de {settings.tables} ocupadas</span>
          <Link className="btn" href="/loja/configuracoes">Configurar mesas e serviço</Link>
        </div>
      </div>

      {offline && <div className="notice" role="alert">{offline}</div>}
      {notice && (
        <div className={`notice${notice.error ? "" : " notice--ok"}`} role={notice.error ? "alert" : "status"}>
          {notice.text}
          {notice.text.startsWith("Abra o caixa") && <> <Link href="/loja/caixa">Ir para o Caixa</Link></>}
        </div>
      )}

      <div className="filters">
        <div className="seg" role="group" aria-label="Quais mesas mostrar">
          <button type="button" className="btn btn--ghost" aria-pressed={!onlyBusy} onClick={() => setOnlyBusy(false)}>Todas</button>
          <button type="button" className="btn btn--ghost" aria-pressed={onlyBusy} onClick={() => setOnlyBusy(true)}>Ocupadas <span className="num muted">{occupied}</span></button>
        </div>
        <form
          className="goto"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(goTo);
            if (n >= 1 && n <= settings.tables) {
              setSel(n);
              setOnlyBusy(false);
              document.getElementById(`mesa-${n}`)?.scrollIntoView({ block: "center" });
            }
            setGoTo("");
          }}
        >
          <label className="sr-only" htmlFor="ir-mesa">Ir para a mesa</label>
          <input id="ir-mesa" className="input num" inputMode="numeric" placeholder="Nº da mesa" value={goTo} onChange={(e) => setGoTo(e.target.value.replace(/\D/g, ""))} />
          <button type="submit" className="btn">Abrir</button>
        </form>
      </div>

      <div className="dining">
        <section aria-label="Mapa de mesas" className="tables">
          {onlyBusy && occupied === 0 && <p className="empty">Nenhuma mesa ocupada.</p>}
          {numbers.filter((n) => !onlyBusy || sessions.some((x) => x.table === n)).map((n) => {
            const s = sessions.find((x) => x.table === n);
            const kitchen = s?.rounds.some((r) => r.status === "cozinha");
            const ready = s?.rounds.some((r) => r.status === "pronto");
            const state = !s ? "livre" : s.billRequested ? "conta" : "ocupada";
            return (
              <button key={n} id={`mesa-${n}`} type="button" className={`table-tile table-tile--${state}`} aria-current={sel === n || undefined} onClick={() => setSel(n)}>
                <strong className="num">{n}</strong>
                <span>{state === "livre" ? "Livre" : state === "conta" ? "Pediu a conta" : `${s!.guests} pessoas`}</span>
                {s && <span className="num">{money(sessionTotal(s))}</span>}
                {(kitchen || ready) && <span className="table-dot">{ready ? "pronto" : "na cozinha"}</span>}
              </button>
            );
          })}
        </section>

        <aside className="panel table-panel" aria-label={sel ? `Mesa ${sel}` : "Mesa"}>
          {tabs === null ? (
            <p className="empty">{offline ?? "Carregando as comandas…"}</p>
          ) : sel === null ? (
            <p className="empty">Escolha uma mesa.</p>
          ) : !session ? (
            <OpenTable key={sel} table={sel} busy={busy} onOpen={(guests) => void send({ acao: "abrir", mesa: sel, pessoas: guests })} />
          ) : (
            <TableDetail key={session.id} session={session} settings={settings} menu={menu} busy={busy} send={send} />
          )}
        </aside>
      </div>
    </>
  );
}

function OpenTable({ table, busy, onOpen }: { table: number; busy: boolean; onOpen: (guests: number) => void }) {
  const [guests, setGuests] = useState(2);
  return (
    <form
      className="table-open"
      onSubmit={(e) => {
        e.preventDefault();
        onOpen(guests);
      }}
    >
      <h2>Mesa {table}</h2>
      <p className="muted">Livre.</p>
      <label className="field">
        <span>Quantas pessoas</span>
        <input className="input num" type="number" min={1} max={30} value={guests} onChange={(e) => setGuests(Math.min(30, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
      </label>
      <button type="submit" className="btn btn--primary" disabled={busy}>Abrir mesa {table}</button>
    </form>
  );
}

function TableDetail(props: {
  session: TableSession;
  settings: DiningSettings;
  menu: MenuDoc;
  busy: boolean;
  send: Send;
}) {
  const { session: s, settings, menu, busy, send } = props;
  const [view, setView] = useState<"comanda" | "lancar" | "conta">(s.billRequested ? "conta" : "comanda");
  const [lines, setAllLines] = useState<RoundLine[]>([]);
  const lineId = useRef(0);
  const setLines = (l: RoundLine[]) => {
    // rodada mudada é outro envio
    roundKey.current = "";
    setAllLines(l);
  };
  // montagem igual, com a mesma observação, soma na linha que já existe
  const add = ({ pick, qty, name, detail, parts, unitCents }: Line) => {
    const note = (pick.kind === "item" && pick.note?.trim()) || "";
    const bare = pick.kind === "item" ? { ...pick, note: "" } : pick;
    const key = JSON.stringify(bare);
    const same = lines.find((x) => x.key === key && x.note === note);
    setLines(same
      ? lines.map((x) => (x === same ? { ...x, qty: x.qty + qty } : x))
      : [...lines, { id: ++lineId.current, key, pick: bare, qty, name, detail, parts, unitCents, note }]);
  };
  const [service, setService] = useState(settings.serviceFeeOn);
  const [split, setSplit] = useState(s.guests);
  const [method, setMethod] = useState("maquininha-credito");
  const [canceling, setCanceling] = useState(false);
  // o mesmo envio repetido (rede ruim) não duplica a rodada no servidor
  const roundKey = useRef("");
  const subtotal = sessionTotal(s);
  const fee = service ? Math.round((subtotal * settings.serviceFeePct) / 100) : 0;
  const total = subtotal + fee;
  const pending = s.rounds.filter((r) => r.status === "cozinha").length;

  return (
    <div className="table-detail">
      <div className="table-head">
        <h2>Mesa {s.table}</h2>
        <span className="muted">{s.guests} pessoas, aberta às {s.openedAt}</span>
      </div>
      <div className="seg" role="group" aria-label="O que ver">
        <button type="button" className="btn btn--ghost" aria-pressed={view === "comanda"} onClick={() => setView("comanda")}>Comanda</button>
        <button type="button" className="btn btn--ghost" aria-pressed={view === "lancar"} onClick={() => setView("lancar")}>Lançar pedido</button>
        <button type="button" className="btn btn--ghost" aria-pressed={view === "conta"} onClick={() => setView("conta")}>Fechar conta</button>
      </div>

      {view === "comanda" && (
        <>
          {s.rounds.length === 0 ? (
            <p className="empty">Nada lançado ainda. Use “Lançar pedido”.</p>
          ) : (
            <ol className="rounds">
              {s.rounds.map((r) => (
                <li key={r.orderCode}>
                  <div className="round-head">
                    <strong className="num">{r.orderCode}</strong>
                    <span className="muted num">{r.at}</span>
                    <span className={`tag ${r.status === "cozinha" ? "tag--accent" : "tag--ok"}`}>{r.status === "cozinha" ? "Na cozinha" : r.status === "pronto" ? "Pronto" : "Servido"}</span>
                  </div>
                  <ItemRows items={r.items} />
                  {r.status !== "servido" && <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send({ acao: "servido", comanda: s.id, codigo: r.orderCode })}>Marcar servido</button>}
                </li>
              ))}
            </ol>
          )}
          <dl className="kv"><dt>Consumo até agora</dt><dd className="big">{money(subtotal)}</dd></dl>
          {!s.billRequested && s.rounds.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => { void send({ acao: "pedir_conta", comanda: s.id }); setView("conta"); }}>Cliente pediu a conta</button>}
          {!canceling ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCanceling(true)}>Cancelar comanda</button>
          ) : (
            <div className="notice">
              <p>Cancelar a comanda da mesa {s.table}? {subtotal > 0 ? `${money(subtotal)} deixam de ser cobrados e as rodadas saem da cozinha.` : "Nada foi lançado nela."}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn--sm btn--strong" disabled={busy} onClick={() => void send({ acao: "cancelar", comanda: s.id, total: subtotal })}>Sim, cancelar</button>
                <button type="button" className="btn btn--sm" onClick={() => setCanceling(false)}>Não</button>
              </div>
            </div>
          )}
        </>
      )}

      {view === "lancar" && (
        <form
          className="launch"
          onSubmit={async (e) => {
            e.preventDefault();
            if (lines.length === 0) return;
            roundKey.current ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
            const ok = await send({ acao: "lancar", comanda: s.id, chave: roundKey.current, itens: lines.map((l) => ({ pick: l.pick, qty: l.qty, unitCents: l.unitCents, note: l.note })) });
            if (!ok) return;
            roundKey.current = "";
            setLines([]);
            setView("comanda");
          }}
        >
          <ItemPicker menu={menu} onAdd={add} />
          {lines.length > 0 && (
            <section aria-label="Esta rodada">
              <h3 className="round-title">Esta rodada</h3>
              <ul className="round-lines">
                {lines.map((l) => (
                  <li key={l.id} className="round-line">
                    <div className="round-line-top">
                      <strong>{l.name}</strong>
                      <span className="num">{money(l.unitCents * l.qty)}</span>
                      <span className="stepper">
                        <button type="button" aria-label={`Tirar um ${l.name}`} onClick={() => setLines(bump(lines, l.id, -1))}>−</button>
                        <span aria-live="polite">{l.qty}</span>
                        <button type="button" aria-label={`Mais um ${l.name}`} onClick={() => setLines(bump(lines, l.id, 1))}>+</button>
                      </span>
                    </div>
                    <Parts item={l} />
                    <input
                      className="input"
                      aria-label={`Observação para a cozinha: ${l.name}`}
                      placeholder="Observação para a cozinha (ex.: sem cebola)"
                      maxLength={140}
                      value={l.note}
                      onChange={(e) => setLines(lines.map((x) => (x === l ? { ...x, note: e.target.value } : x)))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy || lines.length === 0}>
            Enviar para a cozinha{lines.length ? `, ${money(sum(lines))}` : ""}
          </button>
        </form>
      )}

      {view === "conta" && (
        <div className="bill">
          {pending > 0 && <div className="notice">{pending === 1 ? "Uma rodada ainda está" : `${pending} rodadas ainda estão`} na cozinha. Dá para fechar mesmo assim.</div>}
          {s.rounds.length > 0 && (
            <section className="bill-items rounds" aria-label="Itens da conta">
              <ItemRows items={s.rounds.flatMap((r) => r.items)} />
            </section>
          )}
          <dl className="kv">
            <dt>Consumo</dt><dd>{money(subtotal)}</dd>
            {settings.serviceFeeOn && (
              <>
                <dt>
                  <label className="check" style={{ display: "inline-flex" }}>
                    <input type="checkbox" checked={service} onChange={() => setService(!service)} />
                    <span>Serviço ({settings.serviceFeePct}%)</span>
                  </label>
                </dt>
                <dd>{money(fee)}</dd>
              </>
            )}
            <dt className="big">Total</dt><dd className="big">{money(total)}</dd>
          </dl>
          <label className="field">
            <span>Dividir por</span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="input num" style={{ width: 80 }} type="number" min={1} max={30} value={split} onChange={(e) => setSplit(Math.max(1, Number(e.target.value) || 1))} />
              <span className="muted num">{split > 1 ? `${money(Math.ceil(total / split))} por pessoa` : "conta única"}</span>
            </div>
          </label>
          <fieldset className="rules-radio">
            <legend>Forma de pagamento</legend>
            {[
              ["maquininha-credito", "Maquininha, crédito"],
              ["maquininha-debito", "Maquininha, débito"],
              ["pix", "Pix (na maquininha ou na chave da loja)"],
              ["dinheiro", "Dinheiro"],
            ].map(([id, label]) => (
              <label key={id} className="check">
                <input type="radio" name={`pg-${s.table}`} checked={method === id} onChange={() => setMethod(id)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void send({ acao: "fechar", comanda: s.id, forma: method, servico: service, total })}>
            <IconCheck size={14} /> Conta paga, liberar mesa
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- itens ----------

interface RoundLine {
  id: number;
  /** montagem sem a observação, para juntar linhas iguais */
  key: string;
  pick: Line["pick"];
  name: string;
  detail?: string;
  parts?: Line["parts"];
  unitCents: number;
  qty: number;
  note: string;
}

/** soma (ou tira) da linha; chegando a zero, sai da rodada */
function bump(lines: RoundLine[], id: number, d: number): RoundLine[] {
  return lines.flatMap((l) => (l.id !== id ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: l.qty + d }]));
}

/** sabores, borda e adicionais, com o valor de cada um na quantidade da linha (a soma fecha com o item) */
function Parts({ item }: { item: { qty: number; detail?: string; parts?: { label: string; cents: number }[] } }) {
  if (!item.parts) return item.detail ? <small className="item-detail">{item.detail}</small> : null;
  return (
    <ul className="item-parts">
      {item.parts.map((p, k) => (
        <li key={k}><span>{p.label}</span>{p.cents > 0 && <span className="num">{money(p.cents * item.qty)}</span>}</li>
      ))}
    </ul>
  );
}

function ItemRows({ items }: { items: OrderItem[] }) {
  return (
    <ul className="item-rows">
      {items.map((i, k) => (
        <li key={k}>
          <span className="num">{i.qty}x</span>
          <span>{i.name}{i.note && <small> ({i.note})</small>}</span>
          <span className="num">{money(i.qty * i.unitCents)}</span>
          <Parts item={i} />
        </li>
      ))}
    </ul>
  );
}
