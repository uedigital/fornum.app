"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { IconAlert, IconBack } from "@/components/icons";
import { money, parseCents } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";
import { useCart } from "../cart";
import { Totals } from "../menu";
import { MadeWith } from "../made-with";
import { api, declineMessage, draftFromCart, mpEnabled } from "@/lib/payments/client";
import type { CardSubmit } from "./card-brick";
import { CustomerForm, formatPhone, useCustomer } from "../customer";

// o SDK do Mercado Pago só roda no navegador
const CardBrick = dynamic(() => import("./card-brick"), { ssr: false, loading: () => <span className="muted">Carregando o formulário do Mercado Pago…</span> });

const newCode = () => `F-${5014 + Math.floor(Math.random() * 900)}`;

const ONLINE: { id: PaymentMethod; label: string; note: string }[] = [
  { id: "pix", label: "Pix", note: "Aprovação na hora" },
  { id: "credito", label: "Cartão de crédito", note: "Pelo Mercado Pago" },
];
const ON_DELIVERY: { id: PaymentMethod; label: string; note: string }[] = [
  { id: "maquininha", label: "Maquininha", note: "Crédito ou débito, o motoboy leva" },
  { id: "dinheiro", label: "Dinheiro", note: "Informe se precisa de troco" },
];

export function Checkout() {
  const cart = useCart();
  const { customer, ready, save } = useCustomer();
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const estado = useSearchParams().get("estado");
  const mpDown = estado === "erro";
  const [method, setMethod] = useState<PaymentMethod>(mpDown ? "maquininha" : "pix");
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState<string | null>(null);
  const [code] = useState(newCode);
  const [leaving, setLeaving] = useState(false);
  const slug = cart.store.slug;
  // links de estado (erro, recusado) abrem com uma sacola de exemplo
  const seeded = useRef(false);
  useEffect(() => {
    if (estado && !seeded.current && cart.lines.length === 0) {
      seeded.current = true;
      cart.add({ name: "Marguerita", qty: 2, unitCents: 4500 });
      cart.add({ name: "Coca-Cola 600ml", qty: 1, unitCents: 700 });
    }
  }, [estado, cart]);
  const total = cart.totalCents;
  const changeCents = parseCents(change);
  const changeBad = method === "dinheiro" && change !== "" && (changeCents === null || changeCents < total);
  const etaMin = cart.delivery?.ok ? cart.delivery.band.etaMin : 30;

  if (leaving) return <p className="cx-loading">Abrindo o pedido…</p>;
  if (!ready) return <p className="cx-loading">Carregando…</p>;

  if (cart.lines.length === 0) {
    return (
      <main className="cx-page">
        <Back slug={slug} />
        <div className="cx-empty">
          <h1>Sua sacola está vazia</h1>
          <p>Escolha as pizzas no cardápio e volte aqui para pagar.</p>
          <Link className="cx-cta" href={`/c/${slug}`}>Ver o cardápio</Link>
        </div>
      </main>
    );
  }

  const labels: Record<PaymentMethod, string> = {
    pix: `Pagar ${money(total)} com Pix`,
    credito: `Pagar ${money(total)} no crédito`,
    maquininha: "Fazer pedido, pagar na maquininha",
    dinheiro: "Fazer pedido, pagar em dinheiro",
  };

  const liveCard = method === "credito" && mpEnabled && !mpDown;

  const buildOrder = () => ({
    code,
    method,
    totalCents: total,
    address: cart.mode === "delivery" ? cart.address?.text ?? null : null,
    etaMin,
    placedAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  });

  /** Cartão de verdade: o formulário do Mercado Pago gera o token e o servidor do Fornum cria o pagamento. */
  const payCard = async (card: CardSubmit) => {
    setDeclined(null);
    let res;
    try {
      res = await api("/api/pagamentos/cartao", {
        method: "POST",
        body: JSON.stringify({ loja: slug, pedido: draftFromCart(cart, code, etaMin), cartao: card, tipo: card.tipo, cliente: customer }),
      });
    } catch (e) {
      setDeclined(e instanceof Error ? e.message : "Não foi possível falar com o Mercado Pago.");
      throw e;
    }
    if (!res) {
      setDeclined("O pagamento com cartão ainda não está ativo nesta loja. Pague com Pix ou na entrega.");
      throw new Error("nao_configurado");
    }
    if (res.status === "recusado") {
      setDeclined(declineMessage(res.detail));
      throw new Error(res.detail);
    }
    // aprovado ou em análise: o pedido segue e a tela do pedido mostra o andamento
    setLeaving(true);
    cart.place(buildOrder());
    router.push(`/c/${slug}/pedido/${code}`);
  };

  const submit = () => {
    if (changeBad || liveCard || !customer) return;
    const order = buildOrder();
    if (method === "pix") {
      cart.place(order, false);
      router.push(`/c/${slug}/pix`);
      return;
    }
    if (method === "credito") {
      setBusy(true);
      setDeclined(null);
      // no sistema real: Card Payment Brick do Mercado Pago tokeniza o cartão e o servidor cria o pagamento
      window.setTimeout(() => {
        setBusy(false);
        if (estado === "recusado") {
          setDeclined(declineMessage("recusado"));
          return;
        }
        setLeaving(true);
        cart.place(order);
        router.push(`/c/${slug}/pedido/${code}`);
      }, 1200);
      return;
    }
    // maquininha ou dinheiro: o pedido vai direto para o kanban da loja
    setBusy(true);
    setDeclined(null);
    fetch("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loja: slug, pedido: draftFromCart(cart, code, etaMin, method === "dinheiro" ? changeCents : null), cliente: customer, metodo: method }),
    })
      .then(async (res) => {
        const r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.erro ?? "Não foi possível enviar o pedido. Tente de novo.");
        setLeaving(true);
        cart.place(order);
        router.push(`/c/${slug}/pedido/${code}`);
      })
      .catch((e: unknown) => setDeclined(e instanceof Error ? e.message : "Não foi possível enviar o pedido. Tente de novo."))
      .finally(() => setBusy(false));
  };

  return (
    <main className="cx-page">
      <Back slug={slug} />
      <h1 className="cx-title">{customer ? `${customer.firstName}, falta pouco` : "Finalizar pedido"}</h1>

      <section className="cx-card" aria-labelledby="ent">
        <h2 id="ent">{cart.mode === "delivery" ? "Entrega" : "Retirada na loja"}</h2>
        {cart.mode === "delivery" ? (
          <>
            <strong>{cart.address?.text}</strong>
            {cart.delivery?.ok && <span className="muted">Chega em até {etaMin} min, pela rota da loja</span>}
          </>
        ) : (
          <span className="muted">Fica pronto em cerca de 30 min. Avisamos no WhatsApp.</span>
        )}
      </section>

      <section className="cx-card" aria-labelledby="res">
        <h2 id="res">Resumo</h2>
        <ul className="cx-sum">
          {cart.lines.map((l) => (
            <li key={l.key}><span>{l.qty}x {l.name}{l.detail ? <small>{l.detail}</small> : null}</span><span className="num">{money(l.qty * l.unitCents)}</span></li>
          ))}
        </ul>
        <Totals />
      </section>

      <section className="cx-card" aria-labelledby="eu">
        <div className="cx-card-head">
          <h2 id="eu">Seus dados</h2>
          {customer && !editing && <button type="button" className="cx-link" onClick={() => setEditing(true)}>Alterar</button>}
        </div>
        {!customer ? (
          <>
            <div className="cx-step">
              <strong>Para fazer o pedido, precisamos de nome, WhatsApp e e-mail.</strong>
              <p>Fica salvo neste celular. Da próxima vez você só confere e paga.</p>
            </div>
            <CustomerForm submitLabel="Continuar para o pagamento" onSave={save} />
          </>
        ) : editing ? (
          <CustomerForm initial={customer} submitLabel="Salvar dados" onSave={(c) => { save(c); setEditing(false); }} onCancel={() => setEditing(false)} />
        ) : (
          <>
            <strong>{customer.firstName} {customer.lastName}</strong>
            <span className="muted">WhatsApp {formatPhone(customer.phone)}</span>
            <span className="muted">{customer.email}</span>
          </>
        )}
      </section>

      {customer && !editing && (
      <>
      <fieldset className="cx-card cx-pay">
        <legend>Pagar agora</legend>
        {mpDown && (
          <p className="cx-alert" role="alert"><IconAlert size={16} /> O pagamento online está fora do ar agora. Dá para fazer o pedido e pagar na entrega.</p>
        )}
        {ONLINE.map((o) => (
          <PayOption key={o.id} o={o} checked={method === o.id} disabled={mpDown || busy} onPick={() => setMethod(o.id)} />
        ))}
        {liveCard && <CardBrick totalCents={total} email={customer?.email} onPay={payCard} />}
        {method === "credito" && !liveCard && (
          <div className="cx-brick">
            <strong>Formulário do Mercado Pago</strong>
            <span>Número do cartão, validade, código de segurança, nome e CPF. Os dados vão direto para o Mercado Pago, o Fornum não vê o cartão.</span>
          </div>
        )}
      </fieldset>

      <fieldset className="cx-card cx-pay">
        <legend>{cart.mode === "delivery" ? "Pagar na entrega" : "Pagar na retirada"}</legend>
        {ON_DELIVERY.map((o) => (
          <PayOption key={o.id} o={o} checked={method === o.id} disabled={busy} onPick={() => setMethod(o.id)} />
        ))}
        {method === "dinheiro" && (
          <label className="cx-field">
            <span>Troco para quanto?</span>
            <input inputMode="decimal" placeholder="Deixe vazio se não precisa" value={change} onChange={(e) => setChange(e.target.value)} aria-invalid={changeBad || undefined} />
            {changeBad && <small className="cx-err">O troco precisa ser para um valor acima de {money(total)}.</small>}
          </label>
        )}
      </fieldset>

      {declined && (
        <p className="cx-alert" role="alert"><IconAlert size={16} /> {declined}</p>
      )}

      <p className="cx-help">
        Pagamentos online são processados pelo Mercado Pago. O pedido vai para a cozinha assim que o pagamento é aprovado
        {method === "pix" || method === "credito" ? `, e o comprovante chega em ${customer.email}.` : "."}
      </p>

      {!liveCard && (
      <div className="cx-sticky">
        <button type="button" className="cx-cta" onClick={submit} disabled={busy || changeBad} aria-busy={busy}>
          {busy ? (method === "credito" ? "Aprovando com o Mercado Pago…" : "Enviando o pedido…") : labels[method]}
        </button>
      </div>
      )}
      </>
      )}
      <MadeWith />
    </main>
  );
}

function PayOption({ o, checked, disabled, onPick }: { o: { id: string; label: string; note: string }; checked: boolean; disabled: boolean; onPick: () => void }) {
  return (
    <label className="cx-opt cx-opt--pay" data-checked={checked || undefined}>
      <input type="radio" name="pagamento" value={o.id} checked={checked} disabled={disabled} onChange={onPick} />
      <span><strong>{o.label}</strong><small>{o.note}</small></span>
    </label>
  );
}

export function Back({ slug, label = "Cardápio" }: { slug: string; label?: string }) {
  return (
    <Link className="cx-back" href={`/c/${slug}`}><IconBack size={16} />{label}</Link>
  );
}
