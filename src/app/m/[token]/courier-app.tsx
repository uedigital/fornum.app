"use client";

import { useState } from "react";
import { FornumSymbol } from "@/components/brand";
import { DeliveryCodeForm } from "@/components/delivery-code-form";
import { IconCheck } from "@/components/icons";
import { collectText, routeUrl } from "@/lib/courier-message";
import { km, money } from "@/lib/money";
import type { Courier, CourierPayRule, Order, Store } from "@/lib/types";

const CHANNEL: Record<NonNullable<Order["channel"]>, string> = { proprio: "Cardápio", ifood: "iFood", "99food": "99Food" };

export function CourierApp(props: {
  courier: Courier;
  store: Store;
  rule: CourierPayRule;
  shiftLabel: string;
  orders: { order: Order; code: string }[];
  done: { orderCode: string; payoutCents: number }[];
}) {
  const { courier, store, rule } = props;
  const [open, setOpen] = useState(props.orders);
  const [done, setDone] = useState(props.done.map((d) => ({ ...d, how: "código" as string })));
  const payouts = done.reduce((t, d) => t + d.payoutCents, 0);
  const due = Math.max(rule.dailyCents + payouts, rule.minimumCents);

  return (
    <div className="mb">
      <header className="mb-head">
        <FornumSymbol size={22} />
        <div>
          <strong>{courier.name}</strong>
          <span>{store.name}, {props.shiftLabel.toLowerCase()}</span>
        </div>
      </header>

      <section className="mb-sum" aria-label="Seu turno">
        <div><span>Entregas</span><strong className="num">{done.length}</strong></div>
        <div><span>Repasses</span><strong className="num">{money(payouts)}</strong></div>
        <div><span>A receber hoje</span><strong className="num">{money(due)}</strong></div>
      </section>
      {due === rule.minimumCents && rule.dailyCents + payouts < rule.minimumCents && (
        <p className="mb-note">Abaixo do mínimo: a loja completa até {money(rule.minimumCents)}.</p>
      )}

      <h1 className="mb-title">Em rota <span className="num">{open.length}</span></h1>
      {open.length === 0 && <p className="mb-empty">Nenhuma entrega com você agora. Quando a loja mandar um pedido, ele aparece aqui e no seu WhatsApp.</p>}

      {open.map(({ order: o, code }) => {
        const market = o.channel && o.channel !== "proprio";
        return (
          <article key={o.id} className="mb-card">
            <div className="mb-card-top">
              <strong className="num">{o.code}</strong>
              <span className={`mb-chan mb-chan--${o.channel ?? "proprio"}`}>{CHANNEL[o.channel ?? "proprio"]}</span>
            </div>
            <p className="mb-name">{o.customerName}</p>
            <p className="mb-addr">{o.address}</p>
            <p className="mb-meta num">{o.distanceKm !== null ? `${km(o.distanceKm)} da loja` : ""}{o.distanceKm !== null ? ", " : ""}repasse {money(o.courierPayoutCents)}</p>
            <p className={`mb-collect${o.payment.channel === "online" ? " mb-collect--paid" : ""}`}>{collectText(o)}</p>
            {o.address && (
              <a className="cx-cta" href={routeUrl(store, o.address)} target="_blank" rel="noreferrer">Abrir rota no Google Maps</a>
            )}
            {market && (
              <p className="mb-hint">Retirada no {CHANNEL[o.channel!]} já confirmada pela loja. Você só precisa do código que aparece no app do cliente.</p>
            )}
            <DeliveryCodeForm
              expected={code}
              allowWithout={!market}
              help={market ? `O código que aparece no app do ${CHANNEL[o.channel!]} do cliente.` : undefined}
              onDone={(how) => {
                setOpen(open.filter((x) => x.order.id !== o.id));
                setDone([{ orderCode: o.code, payoutCents: o.courierPayoutCents, how: how.code ? "código" : `sem código: ${how.reason}` }, ...done]);
              }}
            />
            {market && <small className="mb-hint">Pedido de marketplace só finaliza com o código, como no app do {CHANNEL[o.channel!]}. Problema na entrega: ligue para a loja.</small>}
          </article>
        );
      })}

      <h2 className="mb-title">Entregues hoje</h2>
      <ul className="mb-done">
        {done.map((d, i) => (
          <li key={`${d.orderCode}-${i}`}>
            <IconCheck size={14} />
            <span className="num">{d.orderCode}</span>
            <span className="muted">{d.how}</span>
            <span className="num">{money(d.payoutCents)}</span>
          </li>
        ))}
      </ul>
      <p className="mb-foot">Link pessoal de {courier.name}. Não repasse: com ele dá para finalizar entregas. A loja pode trocar o link quando quiser.</p>
    </div>
  );
}
