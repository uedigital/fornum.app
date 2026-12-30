"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { dayWord, hhmm as clockOf, whenLabel } from "@/lib/hours";
import { IconCheck } from "@/components/icons";
import { money } from "@/lib/money";
import type { OrderStatus as Status, PaymentMethod } from "@/lib/types";
import { useCart } from "../../cart";
import { track } from "@/lib/track";
import { MadeWith } from "../../made-with";
import { useCustomer } from "../../customer";

const METHOD: Record<PaymentMethod, string> = {
  pix: "Pix",
  credito: "Cartão de crédito",
  maquininha: "Na entrega, maquininha",
  dinheiro: "Na entrega, dinheiro",
};

interface Tracking {
  status: Status;
  type: "delivery" | "retirada";
  payment: "aguardando" | "aprovado" | "na_entrega" | "recusado";
  createdAt: string;
  steps: { status: string; at: string }[];
  scheduledFor: string | null;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const ORDER: Status[] = ["analise", "preparo", "pronto", "entrega", "finalizado"];

/** Consulta o andamento real a cada 10 s, até o pedido terminar. Sem banco, fica null e a tela mostra o exemplo. */
function useTracking(slug: string, code: string) {
  const [t, setT] = useState<Tracking | null>(null);
  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    const pull = async () => {
      try {
        const res = await fetch(`/api/acompanhar/${encodeURIComponent(code)}?loja=${encodeURIComponent(slug)}`, { cache: "no-store" });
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
  }, [slug, code]);
  return t;
}

export function OrderStatus({ code }: { code: string }) {
  const cart = useCart();
  const { customer } = useCustomer();
  const last4 = customer?.phone.slice(-4);
  const slug = cart.store.slug;
  // pedido feito nesta sessão; sem ele, mostra um pedido de exemplo
  const o =
    cart.placed && cart.placed.code === code
      ? cart.placed
      : { code, method: cart.online ? ("pix" as const) : ("maquininha" as const), totalCents: 10999, address: "Rua Exemplo, 1200", etaMin: 60, placedAt: "19:41" };
  const online = o.method === "pix" || o.method === "credito";
  const [h, m] = o.placedAt.split(":").map(Number);
  const at = (add: number) => {
    const t = h * 60 + m + add;
    return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };

  const live = useTracking(slug, code);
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
  const delivery = live ? live.type === "delivery" : !!o.address;
  const reached = (st: Status) => !!live && ORDER.indexOf(live.status) >= ORDER.indexOf(st);
  const timeOf = (st: string) => {
    const hit = live?.steps.filter((x) => x.status === st).at(-1);
    return hit ? hhmm(hit.at) : "";
  };

  const steps = live
    ? [
        { label: live.payment === "aprovado" ? "Pagamento aprovado" : "Pedido recebido", time: timeOf("pago") || hhmm(live.createdAt), done: true },
        { label: live.status === "analise" ? "Aguardando a loja aceitar" : "Em preparo", time: timeOf("preparo"), done: reached("preparo") },
        ...(delivery
          ? [
              { label: "Saiu para entrega", time: timeOf("entrega"), done: reached("entrega") },
              { label: "Entregue", time: timeOf("finalizado"), done: reached("finalizado") },
            ]
          : [
              { label: "Pronto para retirar", time: timeOf("pronto"), done: reached("pronto") },
              { label: "Retirado", time: timeOf("finalizado"), done: reached("finalizado") },
            ]),
      ]
    : [
        { label: online ? "Pagamento aprovado" : "Pedido recebido", time: o.placedAt, done: true },
        { label: "Em preparo", time: at(1), done: true },
        { label: o.address ? "Saiu para entrega" : "Pronto para retirar", time: "", done: false },
        { label: o.address ? "Entregue" : "Retirado", time: "", done: false },
      ];

  const cancelled = live?.status === "cancelado";
  // pedido feito com a loja fechada: entra na cozinha no horário escolhido
  const sched = live?.scheduledFor ? Date.parse(live.scheduledFor) : o.scheduledFor ?? null;
  const waiting = sched !== null && sched > Date.now() && (!live || live.status === "analise");
  const lead = waiting
    ? `Agendado: entra na cozinha ${whenLabel(sched!)}.`
    : !live
    ? "Já está na cozinha."
    : cancelled
      ? "A loja cancelou o pedido. Se você pagou online, o valor volta pelo mesmo meio de pagamento."
      : live.status === "analise"
        ? "A loja já recebeu e vai aceitar em instantes."
        : live.status === "preparo"
          ? "Já está na cozinha."
          : live.status === "pronto"
            ? delivery ? "Está pronto e sai com o motoboy em seguida." : "Está pronto. Pode vir buscar."
            : live.status === "entrega"
              ? "Saiu para entrega."
              : delivery ? "Entregue. Bom apetite!" : "Retirado. Bom apetite!";

  return (
    <main className="cx-page">
      <div className="cx-ok-head">
        <span className="cx-ok-icon" aria-hidden="true"><IconCheck size={22} /></span>
        <h1 className="cx-title">
          {cancelled ? `Pedido ${o.code} cancelado` : customer ? `${customer.firstName}, seu pedido ${o.code} está confirmado` : `Pedido ${o.code} confirmado`}
        </h1>
        <p className="muted" aria-live="polite">{lead}{cancelled ? "" : " Deixe esta tela aberta: ela se atualiza sozinha."}</p>
      </div>

      {!cancelled && <ol className="cx-track">
        {steps.map((s, i) => (
          <li key={i} data-done={s.done || undefined}>
            <span className="cx-dot" aria-hidden="true" />
            <span>{s.label}</span>
            <span className="num muted">{s.time}</span>
          </li>
        ))}
      </ol>}

      <dl className="cx-card cx-kv">
        <dt>{o.address ? "Previsão de entrega" : "Previsão para retirar"}</dt>
        <dd className="num">{sched !== null ? `${dayWord(sched)}, ${clockOf(sched + (o.etaMin - 5) * 60000)} a ${clockOf(sched + (o.etaMin + 5) * 60000)}` : `${at(o.etaMin - 5)} a ${at(o.etaMin + 5)}`}</dd>
        <dt>Pagamento</dt>
        <dd>{METHOD[o.method]}, {money(o.totalCents)}</dd>
        <dt>{o.address ? "Endereço" : "Retirada"}</dt>
        <dd>{o.address ?? cart.store.name}</dd>
      </dl>

      {o.address && !cancelled && live?.status !== "finalizado" && (
        <p className="cx-card cx-code">
          <strong>Código de entrega: {last4 ?? "os 4 últimos números do seu celular"}</strong>
          <span>São os 4 últimos números do seu WhatsApp. O motoboy pede esse código na porta para finalizar a entrega, como no iFood. Não passe o código antes de receber o pedido.</span>
        </p>
      )}

      <Link className="cx-cta cx-cta--ghost" href={`/c/${slug}`}>Voltar ao cardápio</Link>
      <MadeWith />
    </main>
  );
}
