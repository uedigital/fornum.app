"use client";

import Link from "next/link";
import { IconCheck } from "@/components/icons";
import { money } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";
import { useCart } from "../../cart";
import { MadeWith } from "../../made-with";
import { formatPhone, useCustomer } from "../../customer";

const METHOD: Record<PaymentMethod, string> = {
  pix: "Pix",
  credito: "Cartão de crédito",
  maquininha: "Na entrega, maquininha",
  dinheiro: "Na entrega, dinheiro",
};

export function OrderStatus({ code }: { code: string }) {
  const cart = useCart();
  const { customer } = useCustomer();
  const last4 = customer?.phone.slice(-4);
  const slug = cart.store.slug;
  // pedido feito nesta sessão; sem ele, mostra um pedido de exemplo
  const o =
    cart.placed && cart.placed.code === code
      ? cart.placed
      : { code, method: "pix" as const, totalCents: 10999, address: "Rua Exemplo, 1200", etaMin: 60, placedAt: "19:41" };
  const online = o.method === "pix" || o.method === "credito";
  const [h, m] = o.placedAt.split(":").map(Number);
  const at = (add: number) => {
    const t = h * 60 + m + add;
    return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };

  const steps = [
    { label: online ? "Pagamento aprovado" : "Pedido recebido", time: o.placedAt, done: true },
    { label: "Em preparo", time: at(1), done: true },
    { label: o.address ? "Saiu para entrega" : "Pronto para retirar", time: "", done: false },
    { label: o.address ? "Entregue" : "Retirado", time: "", done: false },
  ];

  return (
    <main className="cx-page">
      <div className="cx-ok-head">
        <span className="cx-ok-icon" aria-hidden="true"><IconCheck size={22} /></span>
        <h1 className="cx-title">{customer ? `${customer.firstName}, seu pedido ${o.code} está confirmado` : `Pedido ${o.code} confirmado`}</h1>
        <p className="muted">Já está na cozinha. Cada novidade chega no seu WhatsApp{customer ? ` ${formatPhone(customer.phone)}` : ""}.</p>
      </div>

      <ol className="cx-track">
        {steps.map((s, i) => (
          <li key={i} data-done={s.done || undefined}>
            <span className="cx-dot" aria-hidden="true" />
            <span>{s.label}</span>
            <span className="num muted">{s.time}</span>
          </li>
        ))}
      </ol>

      <dl className="cx-card cx-kv">
        <dt>{o.address ? "Previsão de entrega" : "Previsão para retirar"}</dt>
        <dd className="num">{at(o.etaMin - 5)} a {at(o.etaMin + 5)}</dd>
        <dt>Pagamento</dt>
        <dd>{METHOD[o.method]}, {money(o.totalCents)}</dd>
        <dt>{o.address ? "Endereço" : "Retirada"}</dt>
        <dd>{o.address ?? cart.store.name}</dd>
      </dl>

      {o.address && (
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
