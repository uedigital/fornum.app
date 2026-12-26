"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { IconAlert, IconCheck, IconPause, IconPlay, IconPlus, IconSearch } from "@/components/icons";
import { money, km } from "@/lib/money";
import { quote } from "@/lib/delivery";
import { clock, lateBy, paymentLabel } from "@/lib/order-format";
import type {
  Courier,
  DeliverySettings,
  DistanceBand,
  Order,
  OrderStatus,
  Product,
  WaThread,
} from "@/lib/types";

/* ---------------- estado ---------------- */

interface State {
  orders: Order[];
  threads: WaThread[];
  now: number;
  auto: boolean;
  analiseOpen: boolean;
  filter: "todos" | "delivery" | "retirada";
  selOrder: string | null;
  selThread: string | null;
  finalized: Order[];
  finalizedBase: number;
  seq: number;
  paused: boolean;
}

type Action =
  | { t: "tick" }
  | { t: "toggleAuto" }
  | { t: "analise"; open: boolean }
  | { t: "filter"; v: State["filter"] }
  | { t: "pickOrder"; id: string }
  | { t: "pickThread"; id: string }
  | { t: "accept"; id: string }
  | { t: "reject"; id: string }
  | { t: "advance"; id: string; courierId?: string }
  | { t: "arrive"; order: Order; thread?: WaThread }
  | { t: "send"; threadId: string; text: string }
  | { t: "pause" };

const NEXT: Record<OrderStatus, OrderStatus> = {
  analise: "preparo",
  preparo: "pronto",
  pronto: "entrega",
  entrega: "finalizado",
  finalizado: "finalizado",
  cancelado: "cancelado",
};

function autoMsg(threads: WaThread[], customerId: string, text: string, time: string): WaThread[] {
  return threads.map((th) =>
    th.customerId === customerId ? { ...th, messages: [...th.messages, { from: "auto" as const, text, time }] } : th,
  );
}

function reducer(s: State, a: Action): State {
  const time = clock(s.now);
  switch (a.t) {
    case "tick":
      return { ...s, now: s.now + 1 };
    case "toggleAuto": {
      // ligar o aceite automático aceita o que estava esperando
      if (!s.auto) {
        let threads = s.threads;
        const orders = s.orders.map((o) => {
          if (o.status !== "analise") return o;
          threads = autoMsg(threads, o.customerId, `Pedido ${o.code} confirmado e enviado para a cozinha.`, time);
          return { ...o, status: "preparo" as const };
        });
        return { ...s, auto: true, analiseOpen: false, orders, threads };
      }
      return { ...s, auto: false, analiseOpen: true };
    }
    case "analise":
      return { ...s, analiseOpen: a.open };
    case "filter":
      return { ...s, filter: a.v };
    case "pickOrder": {
      const o = s.orders.find((x) => x.id === a.id);
      const th = o && s.threads.find((t) => t.customerId === o.customerId);
      return { ...s, selOrder: a.id, selThread: th ? th.id : s.selThread };
    }
    case "pickThread": {
      const th = s.threads.find((t) => t.id === a.id);
      const o = th?.orderCode ? s.orders.find((x) => x.code === th.orderCode) : undefined;
      return {
        ...s,
        selThread: a.id,
        selOrder: o ? o.id : s.selOrder,
        threads: s.threads.map((t) => (t.id === a.id ? { ...t, unread: 0 } : t)),
      };
    }
    case "accept": {
      const o = s.orders.find((x) => x.id === a.id)!;
      return {
        ...s,
        orders: s.orders.map((x) => (x.id === a.id ? { ...x, status: "preparo" } : x)),
        threads: autoMsg(s.threads, o.customerId, `Pedido ${o.code} confirmado e enviado para a cozinha.`, time),
      };
    }
    case "reject": {
      const o = s.orders.find((x) => x.id === a.id)!;
      return {
        ...s,
        orders: s.orders.filter((x) => x.id !== a.id),
        threads: autoMsg(s.threads, o.customerId, `Pedido ${o.code} não pôde ser aceito. Se foi pago online, o estorno é automático.`, time),
      };
    }
    case "advance": {
      const o = s.orders.find((x) => x.id === a.id);
      if (!o) return s;
      let to = NEXT[o.status];
      if (o.status === "pronto" && o.type === "retirada") to = "finalizado";
      if (to === "finalizado") {
        return {
          ...s,
          orders: s.orders.filter((x) => x.id !== a.id),
          finalized: [{ ...o, status: "finalizado" }, ...s.finalized],
          threads: autoMsg(s.threads, o.customerId, o.type === "retirada" ? `Pedido ${o.code} retirado. Obrigado!` : `Pedido ${o.code} entregue. Bom apetite!`, time),
          selOrder: s.selOrder === a.id ? null : s.selOrder,
        };
      }
      const msg =
        to === "pronto"
          ? o.type === "retirada"
            ? `Pedido ${o.code} pronto para retirar na loja.`
            : null
          : to === "entrega"
            ? `Pedido ${o.code} saiu para entrega.`
            : null;
      return {
        ...s,
        orders: s.orders.map((x) =>
          x.id === a.id
            ? { ...x, status: to, courierId: a.courierId ?? x.courierId, customerNotified: to === "pronto" && x.type === "retirada" ? true : x.customerNotified }
            : x,
        ),
        threads: msg ? autoMsg(s.threads, o.customerId, msg, time) : s.threads,
      };
    }
    case "arrive": {
      const order = { ...a.order, status: (s.auto ? "preparo" : "analise") as OrderStatus };
      let threads = s.threads;
      if (a.thread && !threads.some((t) => t.id === a.thread!.id)) threads = [a.thread, ...threads];
      threads = threads.map((t) =>
        t.customerId === order.customerId
          ? {
              ...t,
              orderCode: order.code,
              unread: t.unread + 1,
              messages: [
                ...t.messages,
                { from: "in" as const, text: "Oi! Acabei de fazer um pedido pelo link.", time },
                ...(s.auto ? [{ from: "auto" as const, text: `Pedido ${order.code} confirmado e enviado para a cozinha.`, time }] : []),
              ],
            }
          : t,
      );
      // conversa com mensagem nova sobe para o topo
      threads = [...threads.filter((t) => t.customerId === order.customerId), ...threads.filter((t) => t.customerId !== order.customerId)];
      return { ...s, orders: [...s.orders, order], threads, seq: s.seq + 1 };
    }
    case "send":
      return {
        ...s,
        threads: s.threads.map((t) =>
          t.id === a.threadId ? { ...t, messages: [...t.messages, { from: "out", text: a.text, time }] } : t,
        ),
      };
    case "pause":
      return { ...s, paused: !s.paused };
  }
}

/* ---------------- simulação ---------------- */

const SIM_PEOPLE = [
  { id: "sim-helena", name: "Helena" },
  { id: "sim-otavio", name: "Otávio" },
  { id: "sim-bianca", name: "Bianca" },
  { id: "sim-diego", name: "Diego" },
  { id: "sim-renata", name: "Renata" },
  { id: "sim-gustavo", name: "Gustavo" },
  { id: "juliana", name: "Juliana" },
  { id: "marcos", name: "Marcos" },
];

function rnd<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeOrder(s: State, products: Product[], bands: DistanceBand[], settings: DeliverySettings) {
  const person = rnd(SIM_PEOPLE);
  const pizzas = products.filter((p) => p.isPizza && p.available && p.categoryId !== "combos");
  const drinks = products.filter((p) => !p.isPizza);
  const items = [{ qty: Math.random() < 0.4 ? 2 : 1, ...pick(rnd(pizzas)) }];
  if (Math.random() < 0.5) items.push({ qty: 1, ...pick(rnd(drinks)) });
  const subtotal = items.reduce((t, i) => t + i.qty * i.unitCents, 0);
  const isDelivery = Math.random() < 0.75;
  const dist = Math.round((0.6 + Math.random() * 9.2) * 10) / 10;
  const q = isDelivery ? quote(bands, settings, dist, subtotal) : null;
  const okQ = q && q.ok ? q : null;
  const methods = ["pix", "pix", "pix", "credito", "maquininha", "dinheiro"] as const;
  const m = rnd([...methods]);
  const online = m === "pix" || m === "credito";
  const code = `F-${5014 + s.seq}`;
  const order: Order = {
    id: `o${5014 + s.seq}`,
    code,
    status: "analise",
    type: okQ ? "delivery" : "retirada",
    customerId: person.id,
    customerName: person.name,
    items,
    distanceKm: okQ ? dist : null,
    deliveryFeeCents: okQ ? okQ.feeCents : 0,
    courierPayoutCents: okQ ? okQ.payoutCents : 0,
    courierId: null,
    totalCents: subtotal + (okQ ? okQ.feeCents : 0),
    payment: online
      ? { method: m, channel: "online", status: "aprovado" }
      : m === "maquininha"
        ? { method: m, channel: "na_entrega", status: "na_entrega", cardOnDelivery: Math.random() < 0.5 ? "credito" : "debito" }
        : { method: m, channel: "na_entrega", status: "na_entrega", changeForCents: Math.random() < 0.5 ? 10000 : undefined },
    createdAt: s.now,
    promisedMin: okQ ? okQ.band.etaMin : 30,
  };
  const exists = s.threads.some((t) => t.customerId === person.id);
  const thread: WaThread | undefined = exists
    ? undefined
    : {
        id: `w_${person.id}`,
        customerId: person.id,
        name: person.name,
        kind: "cliente",
        kindLabel: "Primeiro pedido",
        info: "Primeiro pedido pelo cardápio do Fornum.",
        orderCode: code,
        unread: 0,
        messages: [],
      };
  return { order, thread };
}

function pick(p: Product) {
  const kind = p.categoryId === "gourmet" ? "Pizza gourmet " : p.isPizza ? "Pizza clássica " : "";
  return { name: kind + p.name, unitCents: p.promoPriceCents ?? p.priceCents };
}

/* ---------------- componente ---------------- */

export interface BoardProps {
  initial: {
    orders: Order[];
    threads: WaThread[];
    couriers: Courier[];
    nowMin: number;
    finalizedToday: number;
  };
  products: Product[];
  bands: DistanceBand[];
  settings: DeliverySettings;
  whatsapp: string;
}

export function Board({ initial, products, bands, settings, whatsapp }: BoardProps) {
  const params = useSearchParams();
  const estado = params.get("estado");
  const [s, dispatch] = useReducer(reducer, undefined, () => ({
    orders: estado === "vazio" ? [] : initial.orders,
    threads: initial.threads,
    now: initial.nowMin,
    auto: false,
    analiseOpen: true,
    filter: "todos" as State["filter"],
    selOrder: estado === "vazio" ? null : "o5012",
    selThread: "w_juliana",
    finalized: [],
    finalizedBase: estado === "vazio" ? 0 : initial.finalizedToday,
    seq: 0,
    paused: false,
  }));
  const [sim, setSim] = useState(false);
  const [waOpen, setWaOpen] = useState(true);
  const [waDown, setWaDown] = useState(estado === "erro");
  const [toast, setToast] = useState<string | null>(null);
  const [finalOpen, setFinalOpen] = useState(false);
  const stateRef = useRef(s);
  useEffect(() => {
    stateRef.current = s;
  }, [s]);

  // relógio: 1 min real por minuto; na simulação, 1 min a cada 1,5 s
  useEffect(() => {
    const id = window.setInterval(() => dispatch({ t: "tick" }), sim ? 1500 : 60000);
    return () => window.clearInterval(id);
  }, [sim]);

  // simulação do turno: chegam pedidos e a cozinha anda sozinha
  useEffect(() => {
    if (!sim) return;
    const id = window.setInterval(() => {
      const st = stateRef.current;
      if (!st.paused && Math.random() < 0.45) {
        const { order, thread } = makeOrder(st, products, bands, settings);
        dispatch({ t: "arrive", order, thread });
        setToast(`Novo pedido ${order.code}, ${order.customerName}, ${money(order.totalCents)}`);
      }
      for (const o of st.orders) {
        const age = st.now - o.createdAt;
        if (o.status === "preparo" && age > 14 && Math.random() < 0.35) dispatch({ t: "advance", id: o.id });
        else if (o.status === "pronto" && Math.random() < 0.4)
          dispatch({ t: "advance", id: o.id, courierId: o.type === "delivery" ? rnd(initial.couriers).id : undefined });
        else if (o.status === "entrega" && age > 25 && Math.random() < 0.3) dispatch({ t: "advance", id: o.id });
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [sim, products, bands, settings, initial.couriers]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const visible = s.orders.filter((o) => s.filter === "todos" || o.type === s.filter);
  const by = (st: OrderStatus) => visible.filter((o) => o.status === st);
  const analise = by("analise");
  const finalizedCount = s.finalizedBase + s.finalized.length;
  const thread = s.threads.find((t) => t.id === s.selThread) ?? null;
  const courierName = (id: string | null) => initial.couriers.find((c) => c.id === id)?.name ?? "";

  const cols = s.analiseOpen ? "repeat(4, minmax(0, 1fr)) 44px" : "44px repeat(3, minmax(0, 1fr)) 44px";

  return (
    <main className={`work${waOpen ? "" : " work--wa-closed"}`}>
      <section className="board" aria-labelledby="board-title">
        <div className="board-head">
          <h1 id="board-title">Pedidos de hoje</h1>
          <span className="board-clock num" aria-label={`Agora, ${clock(s.now)}`}>{clock(s.now)}</span>
          <button type="button" role="switch" aria-checked={s.auto} className="switch" onClick={() => dispatch({ t: "toggleAuto" })}>
            <span className="switch-track"><span className="switch-knob" /></span>
            Aceite automático
          </button>
          <button
            type="button"
            className={`btn${sim ? " btn--live" : ""}`}
            onClick={() => setSim((v) => !v)}
            aria-pressed={sim}
            title="Simula pedidos chegando e a cozinha andando, para testar o fluxo"
          >
            {sim ? <IconPause /> : <IconPlay />}
            {sim ? "Parar simulação" : "Simular turno"}
          </button>
          <div className="seg" role="group" aria-label="Tipo de pedido">
            {(["todos", "delivery", "retirada"] as const).map((v) => (
              <button key={v} type="button" className="btn btn--ghost" aria-pressed={s.filter === v} onClick={() => dispatch({ t: "filter", v })}>
                {v === "todos" ? "Todos" : v === "delivery" ? "Delivery" : "Retirada"}
              </button>
            ))}
          </div>
          <div className="board-actions">
            <span className={`status-pill${s.paused ? " status-pill--off" : ""}`}>{s.paused ? "Loja pausada" : "Loja aberta"}</span>
            <button type="button" className="btn btn--ghost" onClick={() => dispatch({ t: "pause" })}>
              {s.paused ? "Reabrir loja" : "Pausar loja"}
            </button>
            <button type="button" className="btn btn--primary" onClick={() => setToast("Pedido de balcão: chega na próxima versão, com busca do cliente pelo telefone.")}>
              <IconPlus />
              Novo pedido
            </button>
          </div>
        </div>

        {s.paused && (
          <div className="notice notice--alert" role="status">
            <IconAlert size={18} />
            <span><strong>Loja pausada.</strong> O cardápio mostra a loja fechada e não recebe pedidos novos. Os pedidos em andamento seguem normalmente.</span>
          </div>
        )}

        <div className="columns" style={{ gridTemplateColumns: cols }}>
          {s.analiseOpen ? (
            <Column title="Em análise" count={analise.length} onCollapse={() => dispatch({ t: "analise", open: false })}>
              {analise.length === 0 ? (
                <p className="empty">
                  {s.auto ? "Aceite automático ligado. Pedidos novos vão direto para Em preparo." : "Nenhum pedido esperando aceite."}
                </p>
              ) : (
                analise.map((o) => (
                  <div key={o.id} className="card-wrap">
                    <OrderCard o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                    <div className="card-actions">
                      <button type="button" className="btn btn--sm" onClick={() => dispatch({ t: "reject", id: o.id })}>Recusar</button>
                      <button type="button" className="btn btn--sm btn--strong" onClick={() => dispatch({ t: "accept", id: o.id })}>
                        Aceitar {o.code}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </Column>
          ) : (
            <button type="button" className="strip" onClick={() => dispatch({ t: "analise", open: true })} aria-label={`Abrir a coluna Em análise, ${analise.length} pedidos`}>
              <span className="strip-n num">{analise.length}</span>
              Em análise
              <span className="strip-note">{s.auto ? "aceite automático" : `${analise.length} aguardando`}</span>
            </button>
          )}

          <Column title="Em preparo" count={by("preparo").length}>
            {by("preparo").length === 0 && <p className="empty">Cozinha livre.</p>}
            {by("preparo").map((o) => (
              <div key={o.id} className="card-wrap">
                <OrderCard o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                {s.selOrder === o.id && (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => dispatch({ t: "advance", id: o.id })}>
                    <IconCheck size={14} /> Marcar como pronto
                  </button>
                )}
              </div>
            ))}
          </Column>

          <Column title="Pronto" count={by("pronto").length}>
            {by("pronto").length === 0 && <p className="empty">Nada esperando motoboy ou retirada.</p>}
            {by("pronto").map((o) => (
              <div key={o.id} className="card-wrap">
                <OrderCard o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                {o.type === "delivery" ? (
                  <Dispatch couriers={initial.couriers} onGo={(cid) => dispatch({ t: "advance", id: o.id, courierId: cid })} />
                ) : (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => dispatch({ t: "advance", id: o.id })}>
                    Cliente retirou
                  </button>
                )}
              </div>
            ))}
          </Column>

          <Column title="Em entrega" count={by("entrega").length}>
            {by("entrega").length === 0 && <p className="empty">Nenhum motoboy na rua.</p>}
            {by("entrega").map((o) => (
              <div key={o.id} className="card-wrap">
                <OrderCard o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier={courierName(o.courierId)} />
                {s.selOrder === o.id && (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => dispatch({ t: "advance", id: o.id })}>
                    <IconCheck size={14} /> Marcar como entregue
                  </button>
                )}
              </div>
            ))}
          </Column>

          <button type="button" className="strip" onClick={() => setFinalOpen(true)} aria-label={`Abrir os finalizados de hoje, ${finalizedCount} pedidos`}>
            <span className="strip-n num">{finalizedCount}</span>
            Finalizados
          </button>
        </div>
      </section>

      {waOpen ? (
        <WhatsAppPanel
          threads={s.threads}
          thread={thread}
          whatsapp={whatsapp}
          down={waDown}
          onReconnect={() => setWaDown(false)}
          onPick={(id) => dispatch({ t: "pickThread", id })}
          onSend={(text) => thread && dispatch({ t: "send", threadId: thread.id, text })}
          onClose={() => setWaOpen(false)}
          onOpenOrder={(code) => {
            const o = s.orders.find((x) => x.code === code);
            if (o) dispatch({ t: "pickOrder", id: o.id });
          }}
        />
      ) : (
        <button type="button" className="strip strip--wa" onClick={() => setWaOpen(true)} aria-label="Abrir o WhatsApp da loja">
          WhatsApp da loja
          {s.threads.some((t) => t.unread) && <span className="strip-n num">{s.threads.reduce((n, t) => n + t.unread, 0)}</span>}
        </button>
      )}

      <FinalizedDialog open={finalOpen} onClose={() => setFinalOpen(false)} list={s.finalized} base={s.finalizedBase} courierName={courierName} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}

function Column({ title, count, onCollapse, children }: { title: string; count: number; onCollapse?: () => void; children: React.ReactNode }) {
  const id = `col-${title.replace(/\s/g, "")}`;
  return (
    <section className="col" aria-labelledby={id}>
      <div className="col-head">
        <h2 id={id}>
          {title} <span className="muted num">{count}</span>
        </h2>
        {onCollapse && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCollapse}>Recolher</button>
        )}
      </div>
      <div className="col-body">{children}</div>
    </section>
  );
}

function OrderCard({ o, now, selected, onPick, courier }: { o: Order; now: number; selected: boolean; onPick: () => void; courier: string }) {
  const age = now - o.createdAt;
  const late = lateBy(o, now);
  const pay = paymentLabel(o.payment);
  return (
    <button type="button" className="order" aria-current={selected || undefined} onClick={onPick}>
      <span className="order-top">
        <strong className="num">{o.code}</strong>
        <span className={`order-age num${late ? " order-age--late" : ""}`}>{age} min</span>
      </span>
      <strong className="order-name">{o.customerName}</strong>
      {o.status !== "entrega" && o.status !== "pronto" && (
        <span className="order-items">
          {o.items.map((i, k) => (
            <span key={k}>{i.qty}x {i.name}</span>
          ))}
        </span>
      )}
      <dl className="facts">
        {o.type === "retirada" ? (
          <>
            <dt>Retirada</dt>
            <dd>na loja</dd>
          </>
        ) : (
          <>
            {courier && (
              <>
                <dt>Motoboy</dt>
                <dd>{courier}</dd>
              </>
            )}
            <dt>Distância</dt>
            <dd>{o.distanceKm !== null ? km(o.distanceKm) : "sem rota"}</dd>
            {o.status === "entrega" ? (
              <>
                <dt>Repasse</dt>
                <dd>{money(o.courierPayoutCents)}</dd>
              </>
            ) : (
              <>
                <dt>Taxa</dt>
                <dd>{o.deliveryFeeCents ? money(o.deliveryFeeCents) : "grátis"}</dd>
              </>
            )}
          </>
        )}
        {o.status !== "entrega" && (
          <>
            <dt>Total</dt>
            <dd>{money(o.totalCents)}</dd>
          </>
        )}
      </dl>
      <span className="order-tags">
        {late > 0 && (
          <span className="tag tag--alert">
            <IconAlert size={12} />
            Passou {late} min do previsto
          </span>
        )}
        {o.scheduledFor && <span className="tag">Agendado para {o.scheduledFor}</span>}
        {o.status === "pronto" && o.customerNotified && <span className="tag">Cliente avisado</span>}
        <span className={`tag${pay.tone === "ok" ? " tag--ok" : pay.tone === "alert" ? " tag--alert" : ""}`}>{pay.text}</span>
      </span>
    </button>
  );
}

function Dispatch({ couriers, onGo }: { couriers: Courier[]; onGo: (id: string) => void }) {
  const [cid, setCid] = useState(couriers[0]?.id ?? "");
  return (
    <div className="dispatch">
      <label className="sr-only" htmlFor={`m-${cid}`}>Motoboy</label>
      <select id={`m-${cid}`} className="input input--sm" value={cid} onChange={(e) => setCid(e.target.value)}>
        {couriers.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <button type="button" className="btn btn--sm btn--strong" onClick={() => onGo(cid)}>Saiu para entrega</button>
    </div>
  );
}

function WhatsAppPanel(props: {
  threads: WaThread[];
  thread: WaThread | null;
  whatsapp: string;
  down: boolean;
  onReconnect: () => void;
  onPick: (id: string) => void;
  onSend: (text: string) => void;
  onClose: () => void;
  onOpenOrder: (code: string) => void;
}) {
  const { threads, thread, whatsapp, down } = props;
  const [q, setQ] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const unreadCount = threads.filter((t) => t.unread > 0).length;
  const list = useMemo(
    () =>
      threads.filter(
        (t) => (!onlyUnread || t.unread > 0) && t.name.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [threads, q, onlyUnread],
  );

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [thread?.messages.length, thread?.id]);

  return (
    <aside className="wa" aria-label="WhatsApp da loja">
      <div className="wa-head">
        <div className="wa-title">
          <strong>WhatsApp da loja</strong>
          {down ? (
            <span className="wa-down">Desconectado</span>
          ) : (
            <span className="wa-on">Conectado, {whatsapp}</span>
          )}
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={props.onClose}>Recolher</button>
      </div>

      {down ? (
        <div className="wa-error">
          <IconAlert size={22} />
          <strong>O WhatsApp da loja caiu</strong>
          <p>As mensagens automáticas dos pedidos estão na fila e saem assim que reconectar. Abra o WhatsApp no celular da loja e leia o código de novo.</p>
          <button type="button" className="btn btn--primary" onClick={props.onReconnect}>Reconectar</button>
        </div>
      ) : (
        <div className="wa-body">
          <div className="wa-list">
            <div className="wa-search">
              <label className="sr-only" htmlFor="busca-contato">Buscar contato</label>
              <span className="wa-search-box">
                <IconSearch size={14} />
                <input id="busca-contato" type="search" className="input" placeholder="Buscar contato" value={q} onChange={(e) => setQ(e.target.value)} />
              </span>
              <div className="wa-filters">
                <button type="button" className="btn btn--sm" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Todas</button>
                <button type="button" className="btn btn--sm" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
                  Não lidas {unreadCount > 0 && <span className="num">{unreadCount}</span>}
                </button>
              </div>
            </div>
            <div className="wa-contacts">
              {list.length === 0 && <p className="empty">Nenhuma conversa.</p>}
              {list.map((t) => {
                const last = t.messages[t.messages.length - 1];
                return (
                  <button key={t.id} type="button" className="ct" aria-current={thread?.id === t.id || undefined} onClick={() => props.onPick(t.id)}>
                    <span className="ct-top">
                      <strong style={{ fontWeight: t.unread ? 700 : 600 }}>{t.name}</strong>
                      <span className="num">{last?.time}</span>
                    </span>
                    <span className={`ct-kind ct-kind--${t.kind}`}>{t.kindLabel}</span>
                    <span className="ct-prev">
                      <span>{last?.text}</span>
                      {t.unread > 0 && <span className="ct-badge num">{t.unread}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {thread ? (
            <div className="wa-chat">
              <div className="wa-chat-head">
                <div>
                  <strong>{thread.name}</strong>
                  <span className={`ct-kind ct-kind--${thread.kind}`}>{thread.kindLabel}</span>
                </div>
                <p>{thread.info}</p>
                <div className="wa-chat-actions">
                  {thread.orderCode && (
                    <button type="button" className="btn btn--sm" onClick={() => props.onOpenOrder(thread.orderCode!)}>
                      Ver pedido {thread.orderCode}
                    </button>
                  )}
                  <a className="btn btn--sm" href="/loja/clientes">
                    {thread.kind === "novo_contato" ? "Cadastrar cliente" : thread.kind === "fornecedor" ? "Ver contato" : "Ver cadastro"}
                  </a>
                </div>
              </div>
              <div className="wa-log" role="log" aria-label={`Conversa com ${thread.name}`} ref={logRef}>
                {thread.messages.map((m, i) => (
                  <div key={i} className={`bubble bubble--${m.from}`}>
                    {m.from === "auto" && <span className="bubble-auto">Automática</span>}
                    {m.text}
                    <span className="bubble-time num">{m.time}</span>
                  </div>
                ))}
              </div>
              <form
                className="wa-compose"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  props.onSend(draft.trim());
                  setDraft("");
                }}
              >
                <label className="sr-only" htmlFor="wa-msg">Mensagem para {thread.name}</label>
                <input id="wa-msg" className="input" autoComplete="off" placeholder="Escreva uma mensagem" value={draft} onChange={(e) => setDraft(e.target.value)} />
                <button type="submit" className="btn" disabled={!draft.trim()}>Enviar</button>
              </form>
            </div>
          ) : (
            <div className="wa-chat"><p className="empty">Escolha uma conversa.</p></div>
          )}
        </div>
      )}
    </aside>
  );
}

function FinalizedDialog({ open, onClose, list, base, courierName }: { open: boolean; onClose: () => void; list: Order[]; base: number; courierName: (id: string | null) => string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="fin-title">
      <div className="modal-head">
        <h2 id="fin-title">Finalizados hoje <span className="muted num">{base + list.length}</span></h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Fechar</button>
      </div>
      <div className="modal-body">
        {list.length === 0 ? (
          <p className="muted">Os {base} pedidos de antes da abertura desta tela aparecem no histórico. Os que você finalizar agora entram aqui.</p>
        ) : (
          <ul className="fin-list">
            {list.map((o) => (
              <li key={o.id}>
                <strong className="num">{o.code}</strong> {o.customerName}
                <span className="muted">{o.type === "retirada" ? "retirada" : `entregue por ${courierName(o.courierId)}`}</span>
                <span className="num">{money(o.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
