"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { hhmm, whenLabel } from "@/lib/hours";
import type { Slot, StoreClock } from "@/lib/data/schedule";
import { useRouter, useSearchParams } from "next/navigation";
import { IconAlert, IconBack } from "@/components/icons";
import { money, parseCents } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";
import { useCart } from "../cart";
import { track } from "@/lib/track";
import { Totals } from "../menu";
import { MadeWith } from "../made-with";
import { ddmm } from "@/lib/loyalty";
import { api, declineMessage, draftFromCart } from "@/lib/payments/client";
import type { CardSubmit } from "./card-brick";
import { CustomerForm, formatPhone, useCustomer } from "../customer";

// o SDK do Mercado Pago só roda no navegador
const CardBrick = dynamic(() => import("./card-brick"), { ssr: false, loading: () => <span className="muted">Carregando o formulário do Mercado Pago…</span> });

const newCode = () => `F-${5014 + Math.floor(Math.random() * 900)}`;
// chave do link de acompanhamento: sem ela o link não mostra os dados pessoais
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const ONLINE: { id: PaymentMethod; label: string; note: string }[] = [
  { id: "pix", label: "Pix", note: "Aprovação na hora" },
  { id: "credito", label: "Cartão de crédito", note: "Pelo Mercado Pago" },
];
const ON_DELIVERY: { id: PaymentMethod; label: string; note: string }[] = [
  { id: "maquininha", label: "Maquininha", note: "Crédito ou débito" },
  { id: "dinheiro", label: "Dinheiro", note: "Informe se precisa de troco" },
];

export function Checkout() {
  const cart = useCart();
  const { customer, ready, save } = useCustomer();
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const estado = useSearchParams().get("estado");
  const online = cart.online;
  const mpDown = online && estado === "erro";
  const [method, setMethod] = useState<PaymentMethod>(online && !mpDown ? "pix" : "maquininha");
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState<string | null>(null);
  const [code] = useState(newCode);
  const [token] = useState(newToken);
  const [leaving, setLeaving] = useState(false);
  const slug = cart.store.slug;
  // loja fechada: o cliente escolhe, sem opção marcada de antemão, abertura ou horário agendado
  const clock = useClock(slug);
  const [when, setWhen] = useState<"abertura" | number | null>(null);
  const closed = !!clock && !clock.open;
  const canSchedule = closed && clock.scheduling.enabled && !!clock.next;
  const firstSlot = canSchedule ? clock.slots[0] : undefined;
  const whenSent: "agora" | "abertura" | number = closed ? (when ?? "agora") : "agora";
  const whenMissing = closed && when === null;
  // o link de estado (erro) abre com uma sacola de exemplo
  const seeded = useRef(false);
  useEffect(() => {
    if (estado && !seeded.current && cart.lines.length === 0) {
      seeded.current = true;
      cart.add({ name: "Coca-Cola 600 ml", qty: 2, unitCents: 999, pick: { kind: "item", productId: "b-coca" } });
    }
  }, [estado, cart]);
  const [useCashback, setUseCashback] = useState(false);
  // saldo e total com desconto vêm do servidor; a tela não faz essa conta
  const { benefits, pending } = useBenefits(slug, customer?.phone ?? "", cart, useCashback, method);
  const total = benefits?.totalCents ?? cart.totalCents;
  const nothingDue = total === 0 && cart.lines.length > 0;
  // cliente chegou ao pagamento: conta como início de compra (Meta, TikTok e Google)
  const began = useRef(false);
  useEffect(() => {
    if (began.current || !ready || estado || cart.lines.length === 0) return;
    began.current = true;
    track("begin_checkout", { valueCents: cart.totalCents, items: cart.lines.map((l) => ({ id: l.pick.productId, name: l.name, priceCents: l.unitCents, qty: l.qty })) });
  }, [ready, estado, cart]);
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

  const liveCard = method === "credito" && online && !mpDown;

  const buildOrder = () => ({
    code,
    method,
    totalCents: total,
    address: cart.mode === "delivery" ? cart.address?.text ?? null : null,
    etaMin,
    placedAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    when: whenSent,
    token,
    useCashback,
    scheduledFor: closed && clock?.next ? (when === "abertura" ? clock.next.start : typeof when === "number" ? when : null) : null,
  });

  /** Cartão de verdade: o formulário do Mercado Pago gera o token e o servidor do Fornum cria o pagamento. */
  const payCard = async (card: CardSubmit) => {
    setDeclined(null);
    let res;
    try {
      res = await api("/api/pagamentos/cartao", {
        method: "POST",
        body: JSON.stringify({ loja: slug, pedido: { ...draftFromCart(cart, code, etaMin, null, whenSent), token }, cartao: card, tipo: card.tipo, cliente: customer, usarCashback: useCashback }),
      });
    } catch (e) {
      setDeclined(e instanceof Error ? e.message : "Não foi possível falar com o Mercado Pago.");
      throw e;
    }
    if (!res) {
      setDeclined("O pagamento com cartão não está disponível agora. Escolha outra forma de pagamento.");
      throw new Error("nao_configurado");
    }
    if (res.status === "recusado") {
      setDeclined(declineMessage(res.detail));
      throw new Error(res.detail);
    }
    // aprovado ou em análise: o pedido segue e a tela do pedido mostra o andamento
    setLeaving(true);
    const saved = res.codigo ?? code;
    cart.place({ ...buildOrder(), code: saved });
    router.push(`/c/${slug}/pedido/${saved}#t=${token}`);
  };

  const submit = () => {
    if (pending || (changeBad && !nothingDue) || (liveCard && !nothingDue) || !customer || whenMissing || (closed && !canSchedule)) return;
    const order = buildOrder();
    if (method === "pix" && !nothingDue) {
      cart.place(order, false);
      router.push(`/c/${slug}/pix`);
      return;
    }
    // o cartão online é enviado pelo formulário do Mercado Pago (payCard)
    if (method === "credito" && !nothingDue) return;
    // maquininha ou dinheiro: o pedido vai direto para o kanban da loja
    setBusy(true);
    setDeclined(null);
    fetch("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loja: slug, pedido: { ...draftFromCart(cart, code, etaMin, method === "dinheiro" && !nothingDue ? changeCents : null, whenSent), token }, cliente: customer, metodo: nothingDue ? "maquininha" : method, usarCashback: useCashback }),
    })
      .then(async (res) => {
        const r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.erro ?? "Não foi possível enviar o pedido. Tente de novo.");
        setLeaving(true);
        const saved: string = r.codigo ?? code;
        cart.place({ ...order, code: saved });
        router.push(`/c/${slug}/pedido/${saved}#t=${token}`);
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
        {cart.mode === "delivery" && cart.offers.pickup && (
          <button type="button" className="cx-link" onClick={() => cart.setMode("retirada")}>Prefiro retirar na loja</button>
        )}
      </section>

      <section className="cx-card" aria-labelledby="res">
        <h2 id="res">Resumo</h2>
        <ul className="cx-sum">
          {cart.lines.map((l) => (
            <li key={l.key}><span>{l.qty}x {l.name}{l.detail ? <small>{l.detail}</small> : null}</span><span className="num">{money(l.qty * l.unitCents)}</span></li>
          ))}
        </ul>
        {benefits && benefits.balanceCents > 0 && (
          <>
            <label className="cx-opt cx-cashback" data-checked={useCashback || undefined}>
              <input type="checkbox" checked={useCashback} disabled={benefits.usableCents === 0} onChange={(e) => setUseCashback(e.target.checked)} />
              <span>{benefits.usableCents > 0 ? `Usar ${money(benefits.usableCents)} de cashback` : `Você tem ${money(benefits.balanceCents)} de cashback`}</span>
            </label>
            {benefits.note && <p className="cx-help">{benefits.note}</p>}
          </>
        )}
        {benefits?.prize && (
          <div className="cx-prize" role="status">
            <strong>Seu prêmio da roleta: {benefits.prize.label}</strong>
            <span>{benefits.prize.reason ?? `Aplicado neste pedido. Vale até ${ddmm(benefits.prize.expiresAt)}.`}</span>
          </div>
        )}
        <Totals totalCents={total} discounts={[{ label: "Prêmio da roleta", cents: benefits?.prize?.cents ?? 0 }, { label: "Cashback", cents: benefits?.cashbackCents ?? 0 }]} />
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

      {customer && !editing && closed && (
        <WhenPicker clock={clock!} canSchedule={canSchedule} firstSlot={firstSlot} when={when} onPick={setWhen} />
      )}

      {customer && !editing && (!closed || (canSchedule && !whenMissing)) && (
      <>
      {nothingDue && <p className="cx-card">O desconto cobriu o pedido inteiro. Não há nada a pagar.</p>}

      {online && !nothingDue && (
        <fieldset className="cx-card cx-pay">
          <legend>Pagar agora</legend>
          {mpDown && (
            <p className="cx-alert" role="alert"><IconAlert size={16} /> O pagamento online está fora do ar agora. Dá para fazer o pedido e pagar na entrega.</p>
          )}
          {ONLINE.map((o) => (
            <PayOption key={o.id} o={o} checked={method === o.id} disabled={mpDown || busy} onPick={() => setMethod(o.id)} />
          ))}
          {liveCard && <CardBrick totalCents={total} email={customer?.email} onPay={payCard} />}
        </fieldset>
      )}

      {!nothingDue && <fieldset className="cx-card cx-pay">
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
      </fieldset>}

      {declined && (
        <p className="cx-alert" role="alert"><IconAlert size={16} /> {declined}</p>
      )}

      {online && (
        <p className="cx-help">
          Pagamentos online são processados pelo Mercado Pago. O pedido vai para a cozinha assim que o pagamento é aprovado
          {method === "pix" || method === "credito" ? `, e o comprovante chega em ${customer.email}.` : "."}
        </p>
      )}

      {(!liveCard || nothingDue) && (
      <div className="cx-sticky">
        <button type="button" className="cx-cta" onClick={submit} disabled={busy || pending || (changeBad && !nothingDue)} aria-busy={busy}>
          {busy ? "Enviando o pedido…" : nothingDue ? "Fazer pedido" : labels[method]}
        </button>
      </div>
      )}
      </>
      )}
      <MadeWith />
    </main>
  );
}

type Benefits = import("@/lib/data/loyalty").Benefits;

/** Pergunta ao servidor o que o telefone tem de desconto para esta sacola. `pending`: a resposta ainda é a anterior. */
function useBenefits(slug: string, phone: string, cart: ReturnType<typeof useCart>, useCashback: boolean, method: string) {
  const key = !phone || cart.lines.length === 0 || (cart.mode === "delivery" && !cart.delivery?.ok)
    ? ""
    : JSON.stringify({ loja: slug, telefone: phone, pedido: draftFromCart(cart, "cotacao", 30), usarCashback: useCashback, metodo: method });
  const [got, setGot] = useState<{ key: string; benefits: Benefits | null }>({ key: "", benefits: null });
  useEffect(() => {
    if (!key) return;
    let stop = false;
    fetch("/api/fidelidade/cotacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: key })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((b) => !stop && setGot({ key, benefits: b && typeof b.totalCents === "number" ? b : null }));
    return () => {
      stop = true;
    };
  }, [key]);
  return { benefits: key ? got.benefits : null, pending: !!key && got.key !== key };
}

/** Situação da loja agora, lida do servidor ao abrir o pagamento e a cada minuto. */
function useClock(slug: string) {
  const [clock, setClock] = useState<StoreClock | null>(null);
  useEffect(() => {
    let stop = false;
    const pull = () =>
      fetch(`/api/horarios?loja=${encodeURIComponent(slug)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((c) => !stop && c && setClock(c))
        .catch(() => undefined);
    void pull();
    const id = window.setInterval(pull, 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [slug]);
  return clock;
}

function WhenPicker({ clock, canSchedule, firstSlot, when, onPick }: { clock: StoreClock; canSchedule: boolean; firstSlot?: Slot; when: "abertura" | number | null; onPick: (w: "abertura" | number) => void }) {
  if (!canSchedule || !clock.next) {
    return (
      <section className="cx-card" aria-labelledby="qd">
        <h2 id="qd">A loja está fechada</h2>
        <p>{clock.next ? `Abre ${whenLabel(clock.next.start)}. ` : ""}Por enquanto a loja não aceita pedidos com ela fechada. Sua sacola fica salva neste celular.</p>
      </section>
    );
  }
  const openFull = !firstSlot || firstSlot.left <= 0;
  const slots = clock.slots;
  return (
    <fieldset className="cx-card cx-when">
      <legend>A loja está fechada. Quando você quer o pedido?</legend>
      <p className="muted">Ela abre {whenLabel(clock.next.start)}. Escolha uma das opções para continuar.</p>
      <label className="cx-opt cx-opt--pay" data-checked={when === "abertura" || undefined}>
        <input type="radio" name="quando" checked={when === "abertura"} disabled={openFull} onChange={() => onPick("abertura")} />
        <span>
          <strong>Na abertura, {whenLabel(clock.next.start)}</strong>
          <small>{openFull ? "Lotado: escolha um horário abaixo." : "Seu pedido é o primeiro a entrar na cozinha quando a loja abrir."}</small>
        </span>
      </label>
      <div className="cx-when-slots" role="radiogroup" aria-label="Horário agendado, de 15 em 15 minutos">
        <strong>Ou agende um horário</strong>
        <div className="cx-slots">
          {slots.slice(1).map((s) => (
            <button
              key={s.at}
              type="button"
              role="radio"
              aria-checked={when === s.at}
              className="cx-slot"
              disabled={s.left <= 0}
              onClick={() => onPick(s.at)}
            >
              {hhmm(s.at)}
              {s.left <= 0 && <small>lotado</small>}
            </button>
          ))}
        </div>
      </div>
      {typeof when === "number" && <p className="cx-step"><strong>Pedido agendado para {whenLabel(when)}.</strong> O pedido entra na cozinha nesse horário.</p>}
    </fieldset>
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
