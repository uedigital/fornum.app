"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { dayWord, hhmm as clockOf, whenLabel } from "@/lib/hours";
import { IconCheck } from "@/components/icons";
import { money } from "@/lib/money";
import type { OrderStatus as Status, PaymentMethod } from "@/lib/types";
import type { Tracking } from "@/lib/data/orders";
import { ddmm } from "@/lib/loyalty";
import { useCart } from "../../cart";
import { track } from "@/lib/track";
import { MadeWith } from "../../made-with";

const METHOD: Record<PaymentMethod, string> = {
  pix: "Pix",
  credito: "Cartão de crédito",
  maquininha: "Na entrega, maquininha",
  dinheiro: "Na entrega, dinheiro",
};

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const ORDER: Status[] = ["analise", "preparo", "pronto", "entrega", "finalizado"];

/** Lê o pedido do servidor a cada 10 s, até ele terminar. null = carregando; "sumiu" = não existe nesta loja. */
function useTracking(slug: string, code: string, key: string | null) {
  const [t, setT] = useState<Tracking | "sumiu" | null>(null);
  useEffect(() => {
    if (key === null) return;
    let stop = false;
    let timer: number | undefined;
    const pull = async () => {
      try {
        const res = await fetch(`/api/acompanhar/${encodeURIComponent(code)}?loja=${encodeURIComponent(slug)}`, { cache: "no-store", headers: key ? { "x-pedido-chave": key } : {} });
        if (res.status === 404) {
          if (!stop) setT("sumiu");
          return;
        }
        if (res.ok) {
          const body = (await res.json()) as Tracking;
          if (stop) return;
          setT(body);
          if (body.status === "finalizado" || body.status === "cancelado") return;
        }
      } catch {
        // sem rede: tenta de novo no próximo ciclo
      }
      if (!stop) timer = window.setTimeout(pull, 10_000);
    };
    void pull();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [slug, code, key]);
  return t;
}

/** Chave do link (depois do #) ou a do pedido feito neste aparelho. null enquanto não se sabe. */
function useKey(code: string) {
  const { placed, ready } = useCart();
  const [key, setKey] = useState<string | null>(null);
  const mine = placed?.code === code ? placed.token : undefined;
  useEffect(() => {
    if (!ready) return;
    const read = () => {
      const fromLink = new URLSearchParams(window.location.hash.slice(1)).get("t");
      // o endereço da barra passa a levar a chave, para poder abrir em outro aparelho
      if (!fromLink && mine) window.history.replaceState(window.history.state, "", `#t=${mine}`);
      setKey((fromLink ?? mine ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64));
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [ready, mine]);
  return key;
}

export function OrderStatus({ code }: { code: string }) {
  const cart = useCart();
  const slug = cart.store.slug;
  const o = useTracking(slug, code, useKey(code));
  // compra concluída: avisa Meta, TikTok e Google uma vez por pedido (o código do pedido evita contar duas vezes)
  useEffect(() => {
    const p = cart.placed;
    if (!p || p.code !== code) return;
    const k = `fornum:conv:${code}`;
    try {
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
    } catch { /* sem armazenamento: segue */ }
    track("purchase", { valueCents: p.totalCents, orderId: code });
  }, [cart.placed, code]);

  if (o === null) return <p className="cx-loading">Carregando o pedido…</p>;
  if (o === "sumiu") {
    return (
      <main className="cx-page">
        <div className="cx-empty">
          <h1>Pedido não encontrado</h1>
          <p>Não achamos este pedido em {cart.store.name}. Confira se o link está completo ou fale com a loja.</p>
          <Link className="cx-cta" href={`/c/${slug}`}>Ver o cardápio</Link>
        </div>
        <MadeWith />
      </main>
    );
  }

  const delivery = o.type === "delivery";
  const reached = (st: Status) => ORDER.indexOf(o.status) >= ORDER.indexOf(st);
  const timeOf = (st: string) => {
    const hit = o.steps.filter((x) => x.status === st).at(-1);
    return hit ? hhmm(hit.at) : "";
  };
  const cancelled = o.status === "cancelado";
  const unpaid = !cancelled && (o.payment === "aguardando" || o.payment === "recusado");

  const steps = [
    {
      label: o.payment === "aprovado" ? "Pagamento aprovado" : o.payment === "aguardando" ? "Aguardando o pagamento" : o.payment === "recusado" ? "Pagamento recusado" : "Pedido recebido",
      time: timeOf("pago") || (unpaid ? "" : hhmm(o.createdAt)),
      done: !unpaid,
    },
    { label: o.status === "analise" ? "Aguardando a loja aceitar" : "Em preparo", time: timeOf("preparo"), done: reached("preparo") },
    ...(delivery
      ? [
          { label: "Saiu para entrega", time: timeOf("entrega"), done: reached("entrega") },
          { label: "Entregue", time: timeOf("finalizado"), done: reached("finalizado") },
        ]
      : [
          { label: "Pronto para retirar", time: timeOf("pronto"), done: reached("pronto") },
          { label: "Retirado", time: timeOf("finalizado"), done: reached("finalizado") },
        ]),
  ];

  // pedido feito com a loja fechada: entra na cozinha no horário escolhido
  const sched = o.scheduledFor ? Date.parse(o.scheduledFor) : null;
  const waiting = sched !== null && sched > Date.now() && o.status === "analise";
  const eta = (add: number) => clockOf((sched ?? Date.parse(o.createdAt)) + (o.etaMin + add) * 60000);
  const lead = cancelled
    ? "A loja cancelou o pedido. Se você pagou online, o valor volta pelo mesmo meio de pagamento."
    : unpaid
      ? o.payment === "recusado" ? "O pagamento não passou e o pedido não foi para a cozinha." : "O pedido vai para a cozinha assim que o pagamento for aprovado."
      : waiting
        ? `Agendado: entra na cozinha ${whenLabel(sched!)}.`
        : o.status === "analise"
          ? "A loja já recebeu e vai aceitar em instantes."
          : o.status === "preparo"
            ? "Já está na cozinha."
            : o.status === "pronto"
              ? delivery ? "Está pronto e sai para entrega em seguida." : "Está pronto. Pode vir buscar."
              : o.status === "entrega"
                ? "Saiu para entrega."
                : delivery ? "Entregue. Bom apetite!" : "Retirado. Bom apetite!";
  const open = !cancelled && o.status !== "finalizado";
  const title = cancelled
    ? `Pedido ${o.code} cancelado`
    : unpaid
      ? `Pedido ${o.code}: ${o.payment === "recusado" ? "pagamento recusado" : "aguardando pagamento"}`
      : o.firstName ? `${o.firstName}, seu pedido ${o.code} está confirmado` : `Pedido ${o.code} confirmado`;

  return (
    <main className="cx-page">
      <div className="cx-ok-head">
        {!cancelled && !unpaid && <span className="cx-ok-icon" aria-hidden="true"><IconCheck size={22} /></span>}
        <h1 className="cx-title">{title}</h1>
        <p className="muted" aria-live="polite">{lead}{open ? " Deixe esta tela aberta: ela se atualiza sozinha." : ""}</p>
      </div>

      {o.earned && !cancelled && (
        <p className="cx-card cx-earned" role="status">
          <strong>Você ganhou {money(o.earned.cents)} de cashback, vale até {ddmm(o.earned.expiresAt)}</strong>
          <span className="muted">Use no próximo pedido, com o mesmo WhatsApp.</span>
        </p>
      )}

      {!cancelled && <ol className="cx-track">
        {steps.map((s, i) => (
          <li key={i} data-done={s.done || undefined}>
            <span className="cx-dot" aria-hidden="true" />
            <span>{s.label}</span>
            <span className="num muted">{s.time}</span>
          </li>
        ))}
      </ol>}

      <section className="cx-card" aria-labelledby="itens">
        <h2 id="itens">Seu pedido</h2>
        <ul className="cx-sum">
          {o.items.map((l, i) => (
            <li key={i}><span>{l.qty}x {l.name}{l.detail ? <small>{l.detail}</small> : null}</span><span className="num">{money(l.totalCents)}</span></li>
          ))}
        </ul>
        <dl className="cx-totals num">
          <dt>Subtotal</dt>
          <dd>{money(o.subtotalCents)}</dd>
          <dt>{delivery ? "Taxa de entrega" : "Retirada na loja"}</dt>
          <dd>{o.feeCents ? money(o.feeCents) : "grátis"}</dd>
          {!!o.prizeCents && (
            <>
              <dt>Prêmio da roleta ({o.prizeLabel})</dt>
              <dd>-{money(o.prizeCents)}</dd>
            </>
          )}
          {!!o.cashbackCents && (
            <>
              <dt>Cashback usado</dt>
              <dd>-{money(o.cashbackCents)}</dd>
            </>
          )}
          {o.discountCents - (o.cashbackCents ?? 0) - (o.prizeCents ?? 0) > 0 && (
            <>
              <dt>Desconto</dt>
              <dd>-{money(o.discountCents - (o.cashbackCents ?? 0) - (o.prizeCents ?? 0))}</dd>
            </>
          )}
          <dt className="cx-total">Total</dt>
          <dd className="cx-total">{money(o.totalCents)}</dd>
        </dl>
      </section>

      <dl className="cx-card cx-kv">
        <dt>Modo</dt>
        <dd>{delivery ? "Entrega" : "Retirada na loja"}</dd>
        {open && (
          <>
            <dt>{delivery ? "Previsão de entrega" : "Previsão para retirar"}</dt>
            <dd className="num">{sched !== null ? `${dayWord(sched)}, ` : ""}{eta(-5)} a {eta(5)}</dd>
          </>
        )}
        <dt>Pagamento</dt>
        <dd>{METHOD[o.method]}{o.payment === "aprovado" ? ", pago" : ""}</dd>
        {o.changeForCents != null && (
          <>
            <dt>Troco para</dt>
            <dd className="num">{money(o.changeForCents)} (levar {money(o.changeForCents - o.totalCents)})</dd>
          </>
        )}
        <dt>{delivery ? "Endereço" : "Retirada"}</dt>
        <dd>{delivery ? o.address || "Oculto neste link" : cart.store.name}</dd>
      </dl>

      {!o.owner && (
        <p className="cx-help">Por segurança, este link não mostra os dados pessoais. Para ver tudo, abra o link completo no aparelho em que o pedido foi feito.</p>
      )}

      {delivery && open && (
        <p className="cx-card cx-code">
          <strong>Código de entrega: {o.deliveryCode ?? "fica com quem fez o pedido"}</strong>
          <span>São os 4 últimos números do {o.owner ? "seu WhatsApp" : "WhatsApp de quem fez o pedido"}. Quem entrega pode pedir esse código na porta para finalizar a entrega, como no iFood. Não passe o código antes de receber o pedido.</span>
        </p>
      )}

      <Link className="cx-cta cx-cta--ghost" href={`/c/${slug}`}>Voltar ao cardápio</Link>
      <MadeWith />
    </main>
  );
}
