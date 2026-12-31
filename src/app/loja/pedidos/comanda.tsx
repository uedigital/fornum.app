"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Kbd, typing } from "@/components/kbd";
import { appName } from "@/lib/delivery-apps/apps";
import { money } from "@/lib/money";
import { clock, dueCents, orderPayment } from "@/lib/order-format";
import type { Order, OrderItem } from "@/lib/types";
import { usePrintPrefs } from "./print-prefs";

/** Largura da bobina em mm: 80 ou 58. */
const PAPER: 80 | 58 = 80;

/** O que o quadro guarda só para o papel. */
export type PrintOrder = Order & { customerOrders?: number; print?: { phone?: string; createdAtIso?: string } };

type Info = { store: string; categories: Record<string, string> };
const ComandaContext = createContext<Info>({ store: "", categories: {} });

/** Nome da loja e categoria de cada produto, para a comanda. */
export function ComandaInfo({ store, categories, products, children }: { store: string; categories: { id: string; name: string }[]; products: { name: string; categoryId: string }[]; children: React.ReactNode }) {
  const byId = new Map(categories.map((c) => [c.id, c.name]));
  const value = { store, categories: Object.fromEntries(products.map((p) => [p.name, byId.get(p.categoryId) ?? ""])) };
  return <ComandaContext.Provider value={value}>{children}</ComandaContext.Provider>;
}

const SP = "America/Sao_Paulo";
const dayMonth = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: SP });
const date = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: SP });
const time = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: SP });

/** Sem o horário gravado, o dia sai do relógio do quadro: hora "no futuro" é de ontem. */
function createdDate(o: PrintOrder): Date {
  const iso = o.print?.createdAtIso;
  if (iso) return new Date(iso);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: SP });
  const d = new Date(`${today}T${clock(o.createdAt)}:00-03:00`);
  return d.getTime() > Date.now() + 5 * 60_000 ? new Date(d.getTime() - 86_400_000) : d;
}

function phoneText(raw: string): string {
  const d = raw.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.startsWith("0800") || (d.length !== 10 && d.length !== 11)) return raw;
  return `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
}

/** O item chega como "Nome (sabores; borda; adicionais; obs: texto)": separa para imprimir uma linha cada. */
function splitItem(i: OrderItem, categories: Record<string, string>, fromApp: boolean) {
  const known = Object.keys(categories).filter((n) => i.name === n || i.name.startsWith(`${n} (`)).sort((a, b) => b.length - a.length)[0];
  const at = known ? (i.name === known ? -1 : known.length) : i.name.endsWith(")") ? i.name.indexOf(" (") : -1;
  const name = at < 0 ? i.name : i.name.slice(0, at);
  let detail = at < 0 ? "" : i.name.slice(at + 2, -1);
  let note = i.note ?? "";
  const obs = /(?:^|; )obs: ([\s\S]*)$/.exec(detail);
  if (obs) {
    detail = detail.slice(0, obs.index);
    note ||= obs[1];
  }
  // app de delivery separa as opções por vírgula; no cardápio a vírgula separa os sabores (meio a meio)
  const lines = detail.split("; ").flatMap((p) => (fromApp || /^1\/\d /.test(p) ? p.split(", ") : [p])).filter(Boolean);
  const flavor = /^1\/\d (.+)$/.exec(lines[0] ?? "")?.[1];
  return { name, lines, note, category: categories[name] ?? (flavor ? categories[flavor] : undefined) };
}

/** Imprime a comanda do pedido pela impressora do navegador. */
export function PrintComanda({ order: o }: { order: Order }) {
  const info = useContext(ComandaContext);
  const [job, setJob] = useState(0);
  useEffect(() => {
    if (!job) return;
    const end = () => setJob(0);
    window.addEventListener("afterprint", end);
    window.print();
    return () => window.removeEventListener("afterprint", end);
  }, [job]);
  // atalho P, só com o foco fora de campos e sem janela aberta (Ctrl+P continua sendo o do navegador)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "p" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setJob((n) => n + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button type="button" className="btn od-print" aria-keyshortcuts="P" title="Atalho: P" onClick={() => setJob((n) => n + 1)}>Imprimir comanda<Kbd>P</Kbd></button>
      {job > 0 && createPortal(<Vias order={o} info={info} />, document.body)}
    </>
  );
}

/** Impressão automática de um pedido da fila: imprime, espera um pouco e chama o próximo. */
export function AutoPrint({ order, onDone }: { order: Order; onDone: () => void }) {
  const info = useContext(ComandaContext);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const hide = () => setShown(false); // some logo, para não sair junto de uma impressão manual
    let next = 0;
    const start = window.setTimeout(() => {
      window.addEventListener("afterprint", hide);
      try { window.print(); } finally { next = window.setTimeout(onDone, 1500); }
    }, 100);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(next);
      window.removeEventListener("afterprint", hide);
    };
  }, [onDone]);
  return shown ? createPortal(<Vias order={order} info={info} />, document.body) : null;
}

/** As vias configuradas neste computador, uma por página no mesmo trabalho de impressão. */
function Vias({ order, info }: { order: Order; info: Info }) {
  const { vias } = usePrintPrefs();
  return <>{Array.from({ length: vias }, (_, n) => <Comanda key={n} order={order} info={info} />)}</>;
}

function Row({ label, value, className }: { label: React.ReactNode; value: React.ReactNode; className?: string }) {
  return <p className={`comanda-row${className ? ` ${className}` : ""}`}><span>{label}</span><span>{value}</span></p>;
}

function Comanda({ order: o, info }: { order: PrintOrder; info: Info }) {
  const x = o.ifood;
  const app = x ? appName(x) : null;
  const created = createdDate(o);
  const phone = o.print?.phone || o.customerPhone;
  const units = o.items.reduce((t, i) => t + i.qty, 0);
  const itemsCents = x ? x.totals.subTotalCents : o.items.reduce((t, i) => t + i.qty * i.unitCents, 0);
  const fee = x ? x.totals.deliveryFeeCents : o.deliveryFeeCents;
  const total = x ? x.totals.orderAmountCents : o.totalCents;
  // desconto sem nome no pedido (ex.: entrega grátis por cupom): o que falta para fechar a conta
  const otherOff = x ? x.totals.benefitsCents : Math.max(0, itemsCents + fee - (o.prizeCents ?? 0) - (o.cashbackCents ?? 0) - total);
  const ref = /(?:^| - )ref\.: (.+?)(?= - |$)/.exec(o.address ?? "");
  const address = ref ? o.address!.replace(ref[0], "") : o.address;
  const at = o.type === "retirada" ? "na retirada" : "na entrega";
  const pay = o.payment;
  const online = pay.channel === "online" && pay.status === "aprovado";
  const unpaid = pay.channel === "online" && pay.status !== "aprovado";
  const courierCharges = pay.method === "ifood" && pay.channel === "na_entrega";
  const way = pay.method === "dinheiro" ? "Dinheiro" : pay.method === "maquininha" ? `Maquininha, ${pay.cardOnDelivery === "debito" ? "débito" : "crédito"}`
    : pay.method === "pix" ? "Pix" : pay.method === "credito" ? "Cartão de crédito" : pay.method === "ifood" ? "iFood" : "99Food";
  return (
    <div className={`comanda comanda--${PAPER}`}>
      <style>{`@page { margin: 0; }`}</style>

      <div className="comanda-head">
        <p>CUPOM NÃO FISCAL</p>
        {info.store && <p><strong>{info.store}</strong></p>}
      </div>

      <p className="comanda-kind">{app ?? (o.type === "mesa" ? `MESA ${o.tableNumber}` : o.type === "retirada" ? "RETIRADA" : "ENTREGA")}</p>
      {app && <p className="comanda-center comanda-big">{o.type === "retirada" ? "RETIRADA" : "ENTREGA"}</p>}
      <p className="comanda-center"><span className="comanda-code comanda-inv">{x ? `#${x.displayId}` : o.code}</span></p>
      {x && <p className="comanda-center">Pedido {o.code}</p>}
      {x?.pickupCode && <p className="comanda-pickup">CÓDIGO DE COLETA<strong>{x.pickupCode}</strong></p>}

      <hr />
      <Row label="Criado em:" value={`${date(created)} ${time(created)}`} />
      {o.scheduledFor && <p className="comanda-inv comanda-box">AGENDADO PARA {dayMonth(new Date(o.scheduledFor))} {time(new Date(o.scheduledFor))}</p>}

      <hr />
      <p className="comanda-client">Cliente: {o.customerName.toLocaleUpperCase("pt-BR")}</p>
      {!!o.customerOrders && <p>Total de pedidos: {o.customerOrders}</p>}
      {phone && <p>Telefone: <strong>{phoneText(phone)}</strong>{x?.localizer ? `, localizador ${x.localizer}` : ""}</p>}

      {o.type === "delivery" && (
        <>
          <hr />
          <p>Entrega feita {x?.deliveredBy === "IFOOD" ? (x.app ? `pela ${app}` : `pelo ${app}`) : "pelo restaurante"}</p>
          {address && <p className="comanda-big">{address}</p>}
          {ref && <p><strong>Referência: {ref[1]}</strong></p>}
          {!o.scheduledFor && <p>Previsão: <strong>{time(new Date(created.getTime() + o.promisedMin * 60_000))}</strong></p>}
        </>
      )}

      <div className="comanda-cols"><span>Qt.</span><span>Descrição</span><span>Valor</span></div>
      <ul>
        {o.items.map((i, k) => {
          const it = splitItem(i, info.categories, !!x);
          return (
            <li key={k}>
              {it.category && <small>{it.category}</small>}
              <div className="comanda-item">
                <span>{i.qty}x</span>
                <span>{it.name}</span>
                <span>{money(i.qty * i.unitCents)}</span>
              </div>
              {it.lines.map((l, n) => <p key={n} className="comanda-extra">{l}</p>)}
              {it.note && <p className="comanda-extra"><span className="comanda-inv">Obs.: {it.note}</span></p>}
            </li>
          );
        })}
      </ul>

      <p>Quantidade de itens: <strong>{units}</strong></p>
      <Row label="Total dos itens(=)" value={money(itemsCents)} />
      {otherOff > 0 && <Row label="Descontos(-)" value={money(otherOff)} />}
      {!!o.prizeCents && <Row label={`Prêmio da roleta${o.prizeLabel ? ` (${o.prizeLabel})` : ""}(-)`} value={money(o.prizeCents)} />}
      {!!o.cashbackCents && <Row label="Cashback usado(-)" value={money(o.cashbackCents)} />}
      {fee > 0 && <Row label="Taxa de entrega(+)" value={money(fee)} />}
      {!!x && x.totals.additionalFeesCents > 0 && <Row label="Taxa de serviço(+)" value={money(x.totals.additionalFeesCents)} />}
      <Row className="comanda-total" label="TOTAL(=)" value={money(total)} />

      {o.type !== "mesa" && (
        <>
          <hr />
          <p className="comanda-right">Forma de pagamento:<br /><strong>{way}</strong></p>
          {online ? (
            <p className="comanda-inv comanda-box">PAGO ONLINE<small>(NÃO cobrar {at})</small></p>
          ) : unpaid ? (
            <p className="comanda-inv comanda-box">PAGAMENTO NÃO CONFIRMADO<small>{orderPayment(o).text}</small></p>
          ) : courierCharges ? (
            <p className="comanda-inv comanda-box">NÃO COBRAR<small>{orderPayment(o).text}</small></p>
          ) : (
            <>
              <p className="comanda-inv comanda-box">COBRAR {at.toUpperCase()}<br />{money(dueCents(o))}</p>
              {!!x && x.payment.prepaidCents > 0 && <p>Já pago no app: {money(x.payment.prepaidCents)}</p>}
              {pay.method === "dinheiro" && !!pay.changeForCents && pay.changeForCents > dueCents(o) && (
                <>
                  <p>Cliente paga com {money(pay.changeForCents)}</p>
                  <p className="comanda-inv comanda-box">{o.type === "delivery" ? "LEVAR TROCO" : "SEPARAR TROCO"}<br />{money(pay.changeForCents - dueCents(o))}</p>
                </>
              )}
            </>
          )}
        </>
      )}

      {x?.notes && <p className="comanda-inv comanda-box">Obs. do pedido: {x.notes}</p>}

      <hr />
      <p className="comanda-center">Impresso em: {date(new Date())} {new Date().toLocaleTimeString("pt-BR", { timeZone: SP })}</p>
      <p className="comanda-center">Fornum.App</p>
    </div>
  );
}
