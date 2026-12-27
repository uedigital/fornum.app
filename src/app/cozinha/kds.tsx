"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FornumSymbol } from "@/components/brand";
import { IconCheck } from "@/components/icons";
import { openChannel } from "@/lib/channel";
import { clock } from "@/lib/order-format";
import { useDiningSettings } from "@/lib/store-settings";
import type { DiningSettings, Order } from "@/lib/types";

type Filter = "todos" | "delivery" | "retirada" | "mesa";
const TYPE_LABEL = (o: Order) => (o.type === "mesa" ? `Mesa ${o.tableNumber}` : o.type === "retirada" ? "Retirada" : "Delivery");

/**
 * KDS: a tela da cozinha no tablet, no lugar da impressora. Mostra o que está Em preparo, do mais antigo para o
 * mais novo. "Pronto" move o pedido no gestor; "Desfazer" traz de volta se tocou sem querer.
 */
export function Kds({ initialOrders, initialNow, dining }: { initialOrders: Order[]; initialNow: number; dining: DiningSettings }) {
  const [diningNow] = useDiningSettings(dining);
  const [orders, setOrders] = useState(initialOrders);
  const [now, setNow] = useState(initialNow);
  const [linked, setLinked] = useState(false);
  const [filter, setFilter] = useState<Filter>("todos");
  const [done, setDone] = useState<Record<string, number[]>>({});
  const [recent, setRecent] = useState<Order[]>([]);
  const chan = useRef<ReturnType<typeof openChannel> | null>(null);

  useEffect(() => {
    const ch = openChannel((m) => {
      if (m.kind === "snapshot") {
        setOrders(m.orders);
        setNow(m.now);
        setLinked(true);
      }
    });
    chan.current = ch;
    ch.post({ kind: "hello" });
    const t = window.setInterval(() => setNow((n) => n + 1), 60000);
    return () => {
      ch.close();
      window.clearInterval(t);
    };
  }, []);

  const queue = orders
    .filter((o) => o.status === "preparo" && (filter === "todos" || o.type === filter))
    .sort((a, b) => a.createdAt - b.createdAt);
  const counts = (t: Filter) => orders.filter((o) => o.status === "preparo" && (t === "todos" || o.type === t)).length;

  const bump = (o: Order) => {
    chan.current?.post({ kind: "bump", id: o.id });
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "pronto" } : x)));
    setRecent((r) => [o, ...r].slice(0, 5));
  };
  const recall = (o: Order) => {
    chan.current?.post({ kind: "recall", id: o.id });
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "preparo" } : x)));
    setRecent((r) => r.filter((x) => x.id !== o.id));
  };

  return (
    <div className="kds">
      <header className="kds-bar">
        <Link href="/loja/pedidos" className="kds-brand" aria-label="Voltar ao gestor de pedidos">
          <FornumSymbol size={24} />
          <span>Cozinha</span>
        </Link>
        <span className="kds-clock num">{clock(now)}</span>
        <div className="kds-filters" role="group" aria-label="Filtrar pedidos">
          {(["todos", "delivery", "retirada", ...(diningNow.enabled ? (["mesa"] as const) : [])] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "todos" ? "Todos" : f === "delivery" ? "Delivery" : f === "retirada" ? "Retirada" : "Mesas"} <span className="num">{counts(f)}</span>
            </button>
          ))}
        </div>
        <span className={`kds-link${linked ? " kds-link--on" : ""}`}>{linked ? "Ligado ao gestor de pedidos" : "Exemplo: abra o gestor em outra aba para ligar"}</span>
        <button type="button" className="kds-full" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>Tela cheia</button>
      </header>

      {queue.length === 0 ? (
        <p className="kds-empty">Nada para preparar agora.</p>
      ) : (
        <main className="kds-grid">
          {queue.map((o) => {
            const age = now - o.createdAt;
            const level = age >= 20 ? "late" : age >= 10 ? "warn" : "ok";
            const marks = done[o.id] ?? [];
            return (
              <article key={o.id} className={`ticket ticket--${o.type} ticket--${level}`}>
                <header>
                  <span className="ticket-type">{TYPE_LABEL(o)}</span>
                  <strong className="num">{o.code}</strong>
                  <span className="ticket-age num">{age} min</span>
                </header>
                {o.type !== "mesa" && <p className="ticket-name">{o.customerName}</p>}
                <ul>
                  {o.items.map((it, k) => {
                    if (it.drink) return null;
                    const on = marks.includes(k);
                    return (
                      <li key={k}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => setDone({ ...done, [o.id]: on ? marks.filter((x) => x !== k) : [...marks, k] })}
                        >
                          <span className="ticket-qty num">{it.qty}x</span>
                          <span>
                            {it.name}
                            {it.note && <em>{it.note}</em>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {o.items.some((i) => i.drink) && (
                  <p className="ticket-bar">+ {o.items.filter((i) => i.drink).reduce((t, i) => t + i.qty, 0)} bebida(s) no balcão</p>
                )}
                <button type="button" className="ticket-bump" onClick={() => bump(o)}>
                  <IconCheck size={20} /> Pronto
                </button>
              </article>
            );
          })}
        </main>
      )}

      {recent.length > 0 && (
        <footer className="kds-recent" aria-label="Prontos há pouco">
          <span>Prontos há pouco:</span>
          {recent.map((o) => (
            <button key={o.id} type="button" onClick={() => recall(o)} aria-label={`Desfazer pronto do ${o.code}`}>
              {o.code} <span>desfazer</span>
            </button>
          ))}
        </footer>
      )}
    </div>
  );
}
