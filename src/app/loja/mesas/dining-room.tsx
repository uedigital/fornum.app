"use client";

import { useEffect, useRef, useState } from "react";
import { IconCheck, IconPlus, IconSearch } from "@/components/icons";
import Link from "next/link";
import { openChannel } from "@/lib/channel";
import { useDiningSettings } from "@/lib/store-settings";
import { money } from "@/lib/money";
import type { Category, DiningSettings, Order, OrderItem, Product, TableSession } from "@/lib/types";

const sum = (items: OrderItem[]) => items.reduce((t, i) => t + i.qty * i.unitCents, 0);
const sessionTotal = (s: TableSession) => s.rounds.reduce((t, r) => t + sum(r.items), 0);
const nowHHMM = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function DiningRoom({ settings: initialSettings, sessions: initialSessions, products, categories }: { settings: DiningSettings; sessions: TableSession[]; products: Product[]; categories: Category[] }) {
  const [settings] = useDiningSettings(initialSettings);
  const [sessions, setSessions] = useState(initialSessions);
  const [sel, setSel] = useState<number | null>(null);
  const [onlyBusy, setOnlyBusy] = useState(false);
  const [goTo, setGoTo] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const seq = useRef(0);
  const chan = useRef<ReturnType<typeof openChannel> | null>(null);
  useEffect(() => {
    const ch = openChannel(() => {});
    chan.current = ch;
    return () => ch.close();
  }, []);

  const session = sel !== null ? sessions.find((s) => s.table === sel) ?? null : null;
  const occupied = sessions.length;
  const update = (table: number, fn: (s: TableSession) => TableSession) => setSessions(sessions.map((s) => (s.table === table ? fn(s) : s)));

  const sendRound = (table: number, items: OrderItem[]) => {
    seq.current += 1;
    const code = `F-${6000 + seq.current}`;
    update(table, (s) => ({ ...s, billRequested: false, rounds: [...s.rounds, { orderCode: code, items, status: "cozinha", at: nowHHMM() }] }));
    const order: Order = {
      id: `mesa-${table}-${seq.current}`, code, status: "preparo", type: "mesa", tableNumber: table, customerId: `mesa-${table}`, customerName: `Mesa ${table}`,
      address: null, items, distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null, totalCents: sum(items),
      payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega" }, createdAt: 74, promisedMin: 25,
    };
    chan.current?.post({ kind: "newOrder", order });
    setNotice(`${code} da mesa ${table} foi para a cozinha. Aparece no gestor de pedidos e na tela da cozinha.`);
  };

  if (!settings.enabled)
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

      {notice && <div className="notice notice--ok" role="status">{notice}</div>}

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
          {Array.from({ length: settings.tables }, (_, i) => i + 1).filter((n) => !onlyBusy || sessions.some((x) => x.table === n)).map((n) => {
            const s = sessions.find((x) => x.table === n);
            const kitchen = s?.rounds.some((r) => r.status === "cozinha");
            const state = !s ? "livre" : s.billRequested ? "conta" : "ocupada";
            return (
              <button key={n} id={`mesa-${n}`} type="button" className={`table-tile table-tile--${state}`} aria-current={sel === n || undefined} onClick={() => setSel(n)}>
                <strong className="num">{n}</strong>
                <span>{state === "livre" ? "Livre" : state === "conta" ? "Pediu a conta" : `${s!.guests} pessoas`}</span>
                {s && <span className="num">{money(sessionTotal(s))}</span>}
                {kitchen && <span className="table-dot">na cozinha</span>}
              </button>
            );
          })}
        </section>

        <aside className="panel table-panel" aria-label={sel ? `Mesa ${sel}` : "Mesa"}>
          {sel === null ? (
            <p className="empty">Escolha uma mesa.</p>
          ) : !session ? (
            <OpenTable
              key={sel}
              table={sel}
              onOpen={(guests) => {
                setSessions([...sessions, { table: sel, openedAt: nowHHMM(), guests, rounds: [], billRequested: false }]);
                setNotice(`Mesa ${sel} aberta para ${guests} ${guests === 1 ? "pessoa" : "pessoas"}.`);
              }}
            />
          ) : (
            <TableDetail
              key={sel}
              session={session}
              settings={settings}
              products={products}
              categories={categories}
              onSend={(items) => sendRound(session.table, items)}
              onServed={(code) => update(session.table, (s) => ({ ...s, rounds: s.rounds.map((r) => (r.orderCode === code ? { ...r, status: "servido" } : r)) }))}
              onBill={() => update(session.table, (s) => ({ ...s, billRequested: true }))}
              onClose={(how) => {
                setSessions(sessions.filter((s) => s.table !== session.table));
                setNotice(`Mesa ${session.table} fechada (${how}) e liberada.`);
              }}
            />
          )}
        </aside>
      </div>
    </>
  );
}

function OpenTable({ table, onOpen }: { table: number; onOpen: (guests: number) => void }) {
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
        <input className="input num" type="number" min={1} max={30} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))} />
      </label>
      <button type="submit" className="btn btn--primary">Abrir mesa {table}</button>
    </form>
  );
}

function TableDetail(props: {
  session: TableSession;
  settings: DiningSettings;
  products: Product[];
  categories: Category[];
  onSend: (items: OrderItem[]) => void;
  onServed: (code: string) => void;
  onBill: () => void;
  onClose: (how: string) => void;
}) {
  const { session: s, settings, products, categories } = props;
  const [view, setView] = useState<"comanda" | "lancar" | "conta">(s.billRequested ? "conta" : "comanda");
  const sellable = products.filter((p) => p.available && !p.combo);
  const [lines, setLines] = useState<RoundLine[]>([]);
  const draft: OrderItem[] = lines.map((l) => ({ qty: l.qty, name: l.name, unitCents: l.unitCents, note: l.note.trim() || undefined, ...(l.drink ? { drink: true } : {}) }));
  const [service, setService] = useState(settings.serviceFeeOn);
  const [split, setSplit] = useState(s.guests);
  const [method, setMethod] = useState("maquininha-credito");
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
                    <span className={`tag ${r.status === "cozinha" ? "tag--accent" : "tag--ok"}`}>{r.status === "cozinha" ? "Na cozinha" : "Servido"}</span>
                  </div>
                  <ul>
                    {r.items.map((i, k) => (
                      <li key={k}><span className="num">{i.qty}x</span> {i.name}{i.note && <small> ({i.note})</small>}<span className="num">{money(i.qty * i.unitCents)}</span></li>
                    ))}
                  </ul>
                  {r.status === "cozinha" && <button type="button" className="btn btn--sm" onClick={() => props.onServed(r.orderCode)}>Marcar servido</button>}
                </li>
              ))}
            </ol>
          )}
          <dl className="kv"><dt>Consumo até agora</dt><dd className="big">{money(subtotal)}</dd></dl>
          {!s.billRequested && s.rounds.length > 0 && <button type="button" className="btn" onClick={() => { props.onBill(); setView("conta"); }}>Cliente pediu a conta</button>}
        </>
      )}

      {view === "lancar" && (
        <form
          className="launch"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.length === 0) return;
            props.onSend(draft);
            setLines([]);
            setView("comanda");
          }}
        >
          <ProductPicker products={sellable} categories={categories} lines={lines} setLines={setLines} />
          {lines.length > 0 && (
            <section aria-label="Esta rodada">
              <ul className="round-lines">
                {lines.map((l) => (
                  <li key={l.pid} className="round-line">
                    <div className="round-line-top">
                      <strong>{l.name}</strong>
                      <span className="num">{money(l.unitCents * l.qty)}</span>
                      <span className="stepper">
                        <button type="button" aria-label={`Tirar um ${l.name}`} onClick={() => setLines(bump(lines, l.pid, -1))}>−</button>
                        <span aria-live="polite">{l.qty}</span>
                        <button type="button" aria-label={`Mais um ${l.name}`} onClick={() => setLines(bump(lines, l.pid, 1))}>+</button>
                      </span>
                    </div>
                    <input
                      className="input"
                      aria-label={`Observação para a cozinha: ${l.name}`}
                      placeholder="Observação para a cozinha (ex.: sem cebola)"
                      value={l.note}
                      onChange={(e) => setLines(lines.map((x) => (x.pid === l.pid ? { ...x, note: e.target.value } : x)))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <button type="submit" className="btn btn--primary" disabled={draft.length === 0}>
            Enviar para a cozinha{draft.length ? `, ${money(sum(draft))}` : ""}
          </button>
        </form>
      )}

      {view === "conta" && (
        <div className="bill">
          {pending > 0 && <div className="notice">{pending === 1 ? "Uma rodada ainda está" : `${pending} rodadas ainda estão`} na cozinha. Dá para fechar mesmo assim.</div>}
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
              ["pix", "Pix (QR do Mercado Pago na tela ou na maquininha)"],
              ["dinheiro", "Dinheiro"],
            ].map(([id, label]) => (
              <label key={id} className="check">
                <input type="radio" name={`pg-${s.table}`} checked={method === id} onChange={() => setMethod(id)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="btn btn--primary" onClick={() => props.onClose(`${money(total)}, ${method.replace("maquininha-", "maquininha ")}`)}>
            <IconCheck size={14} /> Conta paga, liberar mesa
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- seletor de produtos do lançamento ----------

interface RoundLine {
  pid: string;
  name: string;
  unitCents: number;
  qty: number;
  note: string;
  drink: boolean;
}

/** soma (ou tira) da linha; chegando a zero, sai da rodada */
function bump(lines: RoundLine[], pid: string, d: number): RoundLine[] {
  return lines.flatMap((l) => (l.pid !== pid ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: l.qty + d }]));
}

/** busca sem acento e sem diferença de maiúsculas */
const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function ProductPicker({ products, categories, lines, setLines }: { products: Product[]; categories: Category[]; lines: RoundLine[]; setLines: (l: RoundLine[]) => void }) {
  const [q, setQ] = useState("");
  const cats = categories.filter((c) => products.some((p) => p.categoryId === c.id)).sort((a, b) => a.position - b.position);
  const [cat, setCat] = useState(cats[0]?.id ?? "");
  const term = fold(q.trim());
  const shown = term
    ? products.filter((p) => fold(`${p.name} ${p.description}`).includes(term))
    : products.filter((p) => p.categoryId === cat);
  const catName = (id: string) => categories.find((c) => c.id === id)?.short ?? "";
  const qtyOf = (pid: string) => lines.find((l) => l.pid === pid)?.qty ?? 0;
  const add = (p: Product) =>
    setLines(
      qtyOf(p.id)
        ? bump(lines, p.id, 1)
        : [...lines, { pid: p.id, name: p.name, unitCents: p.promoPriceCents ?? p.priceCents, qty: 1, note: "", drink: p.categoryId === "bebidas" }],
    );

  return (
    <div className="picker">
      <div className="picker-search">
        <IconSearch size={16} />
        <input className="input" type="search" placeholder="Buscar pelo nome do produto" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!term && (
        <div className="picker-cats" role="group" aria-label="Categorias">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
              {c.short}
            </button>
          ))}
        </div>
      )}
      <ul className="picker-list" aria-label={term ? `Resultados para ${q}` : "Produtos da categoria"}>
        {shown.length === 0 && <li className="picker-empty">Nada encontrado para “{q}”. Confira a escrita ou procure pela categoria.</li>}
        {shown.map((p) => {
          const n = qtyOf(p.id);
          return (
            <li key={p.id}>
              <button type="button" className="picker-item" onClick={() => add(p)} aria-label={`Adicionar ${p.name}, ${money(p.promoPriceCents ?? p.priceCents)}${n ? `, já tem ${n} na rodada` : ""}`}>
                <strong>{p.name}</strong>
                {(term || p.description) && <small>{term ? `${catName(p.categoryId)}${p.description ? `: ${p.description}` : ""}` : p.description}</small>}
                <span className="price">
                  {money(p.promoPriceCents ?? p.priceCents)}
                  {n > 0 ? <span className="badge">{n}</span> : <IconPlus size={16} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
