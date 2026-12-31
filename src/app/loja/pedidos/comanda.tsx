"use client";

import { appName } from "@/lib/delivery-apps/apps";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { money } from "@/lib/money";
import { clock, orderPayment } from "@/lib/order-format";
import type { Order } from "@/lib/types";

const scheduled = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Imprime a comanda do pedido pela impressora do navegador. */
export function PrintComanda({ order: o }: { order: Order }) {
  const [job, setJob] = useState(0);
  useEffect(() => {
    if (!job) return;
    const end = () => setJob(0);
    window.addEventListener("afterprint", end);
    window.print();
    return () => window.removeEventListener("afterprint", end);
  }, [job]);
  return (
    <>
      <button type="button" className="btn btn--block" onClick={() => setJob((n) => n + 1)}>Imprimir comanda</button>
      {job > 0 && createPortal(<Comanda order={o} />, document.body)}
    </>
  );
}

function Comanda({ order: o }: { order: Order }) {
  const x = o.ifood;
  const where = o.type === "mesa" ? `Mesa ${o.tableNumber}` : o.type === "retirada" ? "Retirada na loja" : x?.deliveredBy === "IFOOD" ? `Entrega ${appName(x)}` : "Entrega";
  return (
    <div className="comanda">
      <h2>{x ? `${appName(x)} #${x.displayId}` : `Pedido ${o.code}`}</h2>
      {x && <p>Pedido {o.code}</p>}
      <p><strong>{where}</strong>, feito às {clock(o.createdAt)}</p>
      {o.scheduledFor && <p><strong>Agendado para {scheduled(o.scheduledFor)}</strong></p>}
      {x?.pickupCode && <p><strong>Código de coleta: {x.pickupCode}</strong></p>}
      <hr />
      <p>{o.customerName}</p>
      {o.customerPhone && <p>{o.customerPhone}{x?.localizer ? `, localizador ${x.localizer}` : ""}</p>}
      {o.type === "delivery" && o.address && <p>{o.address}</p>}
      <hr />
      <ul>
        {o.items.map((i, k) => (
          <li key={k}>
            <span>{i.qty}x {i.name}{i.note && <small>Obs.: {i.note}</small>}</span>
            <span>{money(i.qty * i.unitCents)}</span>
          </li>
        ))}
      </ul>
      {x?.notes && <p><strong>Obs. do pedido: {x.notes}</strong></p>}
      <hr />
      {x ? (
        <>
          {x.totals.deliveryFeeCents > 0 && <p>Taxa de entrega: {money(x.totals.deliveryFeeCents)}</p>}
          {x.totals.additionalFeesCents > 0 && <p>Taxa de serviço: {money(x.totals.additionalFeesCents)}</p>}
          {x.totals.benefitsCents > 0 && <p>Descontos: −{money(x.totals.benefitsCents)}</p>}
          <p><strong>Total do pedido: {money(x.totals.orderAmountCents)}</strong></p>
        </>
      ) : (
        <>
          {o.deliveryFeeCents > 0 && <p>Taxa de entrega: {money(o.deliveryFeeCents)}</p>}
          {!!o.prizeCents && <p>Prêmio da roleta ({o.prizeLabel}): −{money(o.prizeCents)}</p>}
          {!!o.cashbackCents && <p>Cashback usado: −{money(o.cashbackCents)}</p>}
          <p><strong>Total: {money(o.totalCents)}</strong></p>
        </>
      )}
      {o.type !== "mesa" && <p><strong>{orderPayment(o).text}</strong></p>}
    </div>
  );
}
