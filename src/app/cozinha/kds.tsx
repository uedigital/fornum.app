"use client";

import { appName, art, appOf } from "@/lib/delivery-apps/apps";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FornumSymbol } from "@/components/brand";
import { IconCheck } from "@/components/icons";
import { openChannel } from "@/lib/channel";
import { clock, orderPayment } from "@/lib/order-format";
import { useDiningSettings } from "@/lib/store-settings";
import { scheduleText } from "@/lib/hours";
import type { DiningSettings, Order } from "@/lib/types";
import { AutoReady, setServerNow } from "../loja/pedidos/auto-ready";

type Filter = "todos" | "delivery" | "retirada" | "mesa";
const TYPE_LABEL = (o: Order) => (o.type === "mesa" ? `Mesa ${o.tableNumber}` : o.type === "retirada" ? "Retirada" : "Delivery");

/**
 * KDS: a tela da cozinha no tablet, no lugar da impressora. Mostra o que está Em preparo, do mais antigo para o
 * mais novo. "Pronto" move o pedido no gestor; "Desfazer" traz de volta se tocou sem querer.
 */
type LiveOrder = Order & { customerPhone: string; createdAtIso: string };

const patch = (code: string, status: "pronto" | "preparo", loja: string) =>
  fetch(`/api/pedidos/${encodeURIComponent(code)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja, status }) }).catch(() => undefined);

export function Kds({ initialOrders, initialNow, dining, storeSlug, account, canBack = true }: { initialOrders: Order[]; initialNow: number; dining: DiningSettings; storeSlug: string; account?: React.ReactNode; canBack?: boolean }) {
  const [diningNow] = useDiningSettings(dining);
  const [orders, setOrders] = useState(initialOrders);
  const [now, setNow] = useState(initialNow);
  const [linked, setLinked] = useState(false);
  const [filter, setFilter] = useState<Filter>("todos");
  const [done, setDone] = useState<Record<string, number[]>>({});
  const [recent, setRecent] = useState<Order[]>([]);
  // pedido do iFood: pronto só vale quando o iFood confirma; até lá o botão espera
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const chan = useRef<ReturnType<typeof openChannel> | null>(null);
  // pedidos do cardápio vindos do banco: o tablet da cozinha funciona sem o gestor aberto no mesmo aparelho
  const [dbRaw, setDbOrders] = useState<(Order & { ageMin: number })[]>([]);
  const [dbOn, setDbOn] = useState(false);
  // pedido do iFood cancelado no meio do preparo: fica riscado um minuto, para ninguém seguir fazendo
  const [gone, setGone] = useState<(Order & { ageMin: number })[]>([]);
  const cooking = useRef(new Map<string, Order & { ageMin: number }>());
  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch(`/api/pedidos?loja=${storeSlug}`, { cache: "no-store" });
        if (!res.ok) return;
        const { orders: list, ifoodFechados = [], agora } = (await res.json()) as { orders: LiveOrder[]; ifoodFechados?: { code: string; status: string }[]; agora?: string };
        setServerNow(agora);
        if (stop) return;
        setDbOn(true);
        const t = Date.now();
        const next = list.map(({ customerPhone, createdAtIso, ...o }) => {
          void customerPhone;
          return { ...o, ageMin: Math.max(0, Math.round((t - Date.parse(o.scheduledFor ?? createdAtIso)) / 60000)) };
        });
        const canceled = [...cooking.current.values()].filter((o) => ifoodFechados.some((c) => c.code === o.code && c.status === "cancelado"));
        cooking.current = new Map(next.filter((o) => o.ifood && o.status === "preparo").map((o) => [o.code, o]));
        setDbOrders(next);
        if (canceled.length) {
          setGone((g) => [...g, ...canceled]);
          window.setTimeout(() => setGone((g) => g.filter((x) => !canceled.includes(x))), 60_000);
        }
      } catch {
        /* sem rede: tenta de novo */
      }
    };
    void pull();
    const id = window.setInterval(pull, 4000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [storeSlug]);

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

  // idade real de cada pedido, no relógio da tela
  const dbOrders: Order[] = dbRaw.map(({ ageMin, ...o }) => ({ ...o, createdAt: now - ageMin }));
  // ligado ao gestor neste aparelho: a lista dele manda; sozinho e com banco: só pedidos reais
  // pedido do iFood vem sempre do banco (o estado oficial é o do iFood)
  const local = dbOn ? orders.filter((o) => !o.ifood) : orders;
  const chanCodes = new Set(local.map((o) => o.code));
  const all = linked ? [...local, ...dbOrders.filter((o) => !chanCodes.has(o.code))] : dbOn ? dbOrders : orders;
  const queue = all
    .filter((o) => o.status === "preparo" && (filter === "todos" || o.type === filter))
    .concat(gone.filter((o) => filter === "todos" || o.type === filter).map(({ ageMin, ...o }) => ({ ...o, status: "cancelado" as const, createdAt: now - ageMin })))
    .sort((a, b) => a.createdAt - b.createdAt);
  const counts = (t: Filter) => all.filter((o) => o.status === "preparo" && (t === "todos" || o.type === t)).length;

  const bumpIfood = async (o: Order) => {
    setError(null);
    setSent((l) => [...l, o.id]);
    const res = await fetch(`/api/pedidos/${appOf(o.ifood)}/${encodeURIComponent(o.code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, acao: "pronto" }) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { erro?: string; naoAvisado?: boolean } | null;
    if (!res?.ok) setError(data?.erro ?? `Não deu para marcar o ${o.code}. Tente de novo.`);
    else if (data?.naoAvisado) setError(`${o.code} está pronto, mas ${art(o.ifood).o} ${appName(o.ifood)} não foi avisado. O Fornum vai tentar de novo.`);
    // a partir daqui quem segura o botão é o "aguardando" do pedido
    window.setTimeout(() => setSent((l) => l.filter((x) => x !== o.id)), 6000);
  };

  const bump = (o: Order) => {
    if (o.ifood) return void bumpIfood(o);
    chan.current?.post({ kind: "bump", id: o.id });
    if (o.id.startsWith("db_")) {
      void patch(o.code, "pronto", storeSlug);
      setDbOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "pronto" as const } : x)));
    }
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "pronto" } : x)));
    setRecent((r) => [o, ...r].slice(0, 5));
  };
  const recall = (o: Order) => {
    chan.current?.post({ kind: "recall", id: o.id });
    if (o.id.startsWith("db_")) {
      void patch(o.code, "preparo", storeSlug);
      setDbOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "preparo" as const } : x)));
    }
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: "preparo" } : x)));
    setRecent((r) => r.filter((x) => x.id !== o.id));
  };

  return (
    <div className="kds">
      <header className="kds-bar">
        {canBack ? (
          <Link href="/loja" className="kds-brand" aria-label="Fornum, início">
            <FornumSymbol size={24} />
            <span>Cozinha</span>
          </Link>
        ) : (
          <span className="kds-brand">
            <FornumSymbol size={24} />
            <span>Cozinha</span>
          </span>
        )}
        <span className="kds-clock num">{clock(now)}</span>
        <div className="kds-filters" role="group" aria-label="Filtrar pedidos">
          {(["todos", "delivery", "retirada", ...(diningNow.enabled ? (["mesa"] as const) : [])] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "todos" ? "Todos" : f === "delivery" ? "Delivery" : f === "retirada" ? "Retirada" : "Mesas"} <span className="num">{counts(f)}</span>
            </button>
          ))}
        </div>
        <span className={`kds-link${linked || dbOn ? " kds-link--on" : ""}`}>{linked ? "Ligado ao gestor de pedidos" : dbOn ? "Pedidos do cardápio ao vivo" : "Exemplo: abra o gestor em outra aba para ligar"}</span>
        <button type="button" className="kds-full" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>Tela cheia</button>
        {account}
      </header>

      {error && <p className="kds-error" role="alert">{error}</p>}
      {queue.length === 0 ? (
        <p className="kds-empty">Nada para preparar agora.</p>
      ) : (
        <main className="kds-grid">
          {queue.map((o) => {
            const age = now - o.createdAt;
            const level = age >= 20 ? "late" : age >= 10 ? "warn" : "ok";
            const marks = done[o.id] ?? [];
            const canceled = o.status === "cancelado";
            return (
              <article key={o.id} className={`ticket ticket--${o.type} ticket--${level}${canceled ? " ticket--canceled" : ""}`}>
                <header>
                  <span className="ticket-type">{TYPE_LABEL(o)}</span>
                  <strong className="num">{o.code}</strong>
                  <span className="ticket-age num">{age} min</span>
                </header>
                {canceled && <p className="ticket-canceled" role="alert">Cancelado {art(o.ifood).pelo} {appName(o.ifood)}</p>}
                {o.type !== "mesa" && <p className="ticket-name">{o.customerName}</p>}
                {o.scheduledFor && <p className="ticket-name">Agendado para {scheduleText(o.scheduledFor)}</p>}
                {o.ifood && (
                  <div className="ticket-ifood">
                    <span className="ticket-seal">{appName(o.ifood)} #{o.ifood.displayId}</span>
                    <span>{o.ifood.deliveredBy === "IFOOD" ? `Entrega ${appName(o.ifood)}` : o.ifood.deliveredBy === "MERCHANT" ? "Entrega própria" : "Retirada na loja"}{o.ifood.pickupCode ? `, coleta ${o.ifood.pickupCode}` : ""}</span>
                    <span>{orderPayment(o).text}</span>
                    {!canceled && o.ifood.autoReadyAt && <AutoReady at={o.ifood.autoReadyAt} />}
                    {o.ifood.notes && <em>{o.ifood.notes}</em>}
                    {o.ifood.notice && <strong>{o.ifood.notice}</strong>}
                  </div>
                )}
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
                {!canceled && (
                  <button type="button" className="ticket-bump" disabled={!!o.ifood?.waiting || sent.includes(o.id)} onClick={() => bump(o)}>
                    <IconCheck size={20} /> {o.ifood?.waiting || sent.includes(o.id) ? `Aguardando ${art(o.ifood).o} ${appName(o.ifood)}` : "Pronto"}
                  </button>
                )}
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
