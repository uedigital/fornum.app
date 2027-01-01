"use client";

import { appName } from "@/lib/delivery-apps/apps";
import { useEffect, useRef, useState } from "react";
import { FornumSymbol } from "@/components/brand";
import { DeliveryCodeForm } from "@/components/delivery-code-form";
import { IconCheck } from "@/components/icons";
import { AppleIcon, GoogleMapsIcon, WazeIcon } from "@/components/map-icons";
import { appleMapsUrl, collectText, routeUrl, wazeUrl } from "@/lib/courier-message";
import { km, money } from "@/lib/money";
import { dueCents, orderPayment } from "@/lib/order-format";
import type { CourierCheck } from "@/lib/data/courier-checks";
import type { Courier, CourierPayRule, Order, Store } from "@/lib/types";

const CHANNEL: Record<NonNullable<Order["channel"]>, string> = { proprio: "Cardápio", ifood: "iFood", "99food": "99Food" };

export function CourierApp(props: {
  courier: Courier;
  store: Store;
  rule: CourierPayRule;
  shiftLabel: string;
  orders: { order: Order; code: string | null }[];
  done: { orderCode: string; payoutCents: number; how: string }[];
  token: string;
  check: CourierCheck | null;
}) {
  const { courier, store, rule } = props;
  const [open, setOpen] = useState(props.orders);
  const [done, setDone] = useState(props.done);
  const payouts = done.reduce((t, d) => t + d.payoutCents, 0);
  const due = Math.max(rule.dailyCents + payouts, rule.minimumCents);
  // conferido quando a última conferência cobre todos os pedidos que estão com ele agora
  const [check, setCheck] = useState(props.check);
  const checked = open.length > 0 && !!check && open.every((x) => check.orderCodes.includes(x.order.code));

  return (
    <div className="mb">
      <header className="mb-head">
        <FornumSymbol size={22} />
        <div>
          <strong>{courier.name}</strong>
          <span>{store.name}, {props.shiftLabel.toLowerCase()}</span>
        </div>
      </header>

      <LocationShare active={open.length > 0} token={props.token} />

      <section className="mb-sum" aria-label="Seu turno">
        <div><span>Entregas</span><strong className="num">{done.length}</strong></div>
        <div><span>Repasses</span><strong className="num">{money(payouts)}</strong></div>
        <div><span>A receber hoje</span><strong className="num">{money(due)}</strong></div>
      </section>
      {due === rule.minimumCents && rule.dailyCents + payouts < rule.minimumCents && (
        <p className="mb-note">Abaixo do mínimo: a loja completa até {money(rule.minimumCents)}.</p>
      )}

      {open.length > 0 && <Checklist token={props.token} orders={open.map((x) => x.order)} checked={checked} check={check} onChecked={setCheck} />}

      <h1 className="mb-title">Em rota <span className="num">{open.length}</span></h1>
      {open.length === 0 && <p className="mb-empty">Nenhuma entrega com você agora. Quando a loja mandar um pedido, ele aparece aqui e no seu WhatsApp.</p>}

      {open.map(({ order: o, code }) => {
        const market = o.channel && o.channel !== "proprio" && !o.ifood;
        // tira da lista e soma o repasse depois de finalizar
        const finished = (how: string) => {
          setOpen(open.filter((x) => x.order.id !== o.id));
          setDone([{ orderCode: o.code, payoutCents: o.courierPayoutCents, how }, ...done]);
        };
        return (
          <article key={o.id} className="mb-card">
            <div className="mb-card-top">
              <strong className="num">{o.code}</strong>
              <span className={`mb-chan mb-chan--${o.channel ?? "proprio"}`}>{CHANNEL[o.channel ?? "proprio"]}</span>
            </div>
            <p className="mb-name">{o.customerName}</p>
            <ul className="mb-items" aria-label={`Entregar no pedido ${o.code}`}>
              {o.items.map((it, k) => (
                <li key={k}><b className="num">{it.qty}x</b> {it.name}{it.note && <em> ({it.note})</em>}</li>
              ))}
            </ul>
            <p className="mb-addr">{o.address}</p>
            <p className="mb-meta num">{o.distanceKm !== null ? `${km(o.distanceKm)} da loja` : ""}{o.distanceKm !== null ? ", " : ""}repasse {money(o.courierPayoutCents)}</p>
            <p className={`mb-collect${o.payment.channel === "online" ? " mb-collect--paid" : ""}`}>{collectText(o)}</p>
            {!checked && <p className="mb-hint">Confira os pedidos lá em cima antes de sair. A rota e a finalização liberam depois.</p>}
            {checked && o.address && (
              <div className="mb-routes" role="group" aria-label={`Rota até ${o.customerName}`}>
                <a className="cx-cta" href={routeUrl(store, o.address)} target="_blank" rel="noreferrer"><GoogleMapsIcon /> Rota no Google Maps</a>
                <div className="mb-routes-alt">
                  <a className="btn" href={wazeUrl(store, o.address)} target="_blank" rel="noreferrer"><WazeIcon /> Waze</a>
                  <a className="btn" href={appleMapsUrl(store, o.address)} target="_blank" rel="noreferrer"><AppleIcon /> Apple Maps</a>
                </div>
              </div>
            )}
            {market && (
              <p className="mb-hint">Retirada no {CHANNEL[o.channel!]} já confirmada pela loja. Você só precisa do código que aparece no app do cliente.</p>
            )}
            {o.ifood?.localizer && <p className="mb-hint">{o.ifood.app ? <>Localizador da {appName(o.ifood)}: {o.ifood.localizer}.</> : <>Telefone do cliente pelo iFood: {o.customerPhone}, localizador {o.ifood.localizer}.</>}</p>}
            {o.ifood?.notes && <p className="mb-hint">Observação: {o.ifood.notes}</p>}
            {checked && o.ifood && !o.ifood.app && <IfoodDelivered token={props.token} code={o.code} onDone={() => finished("iFood")} />}
            {checked && o.ifood?.app && <DeliveryCodeForm
              expected={null}
              maxDigits={8}
              help={`O código de entrega que aparece no app da ${appName(o.ifood)} do cliente.`}
              verify={async (how) => {
                const res = await fetch("/api/motoboy/entrega", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: props.token, pedido: o.code, ...how }) });
                if (res.ok) return null;
                return ((await res.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não foi possível finalizar. Tente de novo.";
              }}
              onDone={(how) => finished(how.code ? `código ${appName(o.ifood)}` : `sem código: ${how.reason}`)}
            />}
            {checked && !o.ifood && <DeliveryCodeForm
              expected={code}
              verify={
                code === null
                  ? async (how) => {
                      const res = await fetch("/api/motoboy/entrega", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: props.token, pedido: o.code, ...how }) });
                      if (res.ok) return null;
                      return ((await res.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não foi possível finalizar. Tente de novo.";
                    }
                  : undefined
              }
              allowWithout={!market}
              help={market ? `O código que aparece no app do ${CHANNEL[o.channel!]} do cliente.` : undefined}
              onDone={(how) => finished(how.code ? "código" : `sem código: ${how.reason}`)}
            />}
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

/** Pedido do iFood com entrega própria: finaliza sem código. Se a chamada falhar, avisa o motoboy. */
function IfoodDelivered({ token, code, onDone }: { token: string; code: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/motoboy/entrega", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, pedido: code, reason: "iFood" }) }).catch(() => null);
    if (res?.ok) return onDone();
    const body = (await res?.json().catch(() => null)) as { erro?: string } | null | undefined;
    setError(body?.erro ?? (res ? "Não foi possível finalizar. Tente de novo." : "Sem conexão. Tente de novo."));
    setBusy(false);
  };
  return (
    <>
      {error && <p className="cx-alert" role="alert">{error}</p>}
      <button type="button" className="btn btn--block" disabled={busy} onClick={() => void send()}>
        <IconCheck size={14} /> {busy ? "Registrando…" : "Marcar como entregue"}
      </button>
    </>
  );
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Total de itens para conferir na bag, separando bebidas (saem do balcão, não da cozinha). */
function volumes(orders: Order[]) {
  const items = orders.flatMap((o) => o.items);
  const drinks = items.filter((i) => i.drink).reduce((t, i) => t + i.qty, 0);
  const food = items.filter((i) => !i.drink).reduce((t, i) => t + i.qty, 0);
  const parts = [food && `${food} ${food === 1 ? "item da cozinha" : "itens da cozinha"}`, drinks && `${drinks} ${drinks === 1 ? "bebida" : "bebidas"}`].filter(Boolean);
  return parts.join(" e ") || "nenhum item";
}

/** Antes de sair: quantos pedidos, quais, como cada um é pago, e o check de que recebeu tudo. */
function Checklist({ token, orders, checked, check, onChecked }: { token: string; orders: Order[]; checked: boolean; check: CourierCheck | null; onChecked: (c: CourierCheck) => void }) {
  const [marks, setMarks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cash = orders.filter((o) => o.payment.channel !== "online" && o.payment.method === "dinheiro");
  const card = orders.filter((o) => o.payment.channel !== "online" && o.payment.method === "maquininha");
  const paid = orders.filter((o) => o.payment.channel === "online");
  const sum = (l: Order[]) => l.reduce((t, o) => t + dueCents(o), 0);
  const change = cash.reduce((t, o) => t + (o.payment.changeForCents ? o.payment.changeForCents - dueCents(o) : 0), 0);
  const all = orders.every((o) => marks.includes(o.code));
  const n = orders.length;

  return (
    <section className={`mb-check${checked ? " is-done" : ""}`} aria-labelledby="conf">
      <h1 id="conf" className="mb-title">{n === 1 ? "1 pedido com você" : `${n} pedidos com você`}</h1>
      <ul className="mb-check-list">
        {orders.map((o) => (
          <li key={o.id}>
            <label>
              {!checked && (
                <input type="checkbox" checked={marks.includes(o.code)} onChange={(e) => setMarks(e.target.checked ? [...marks, o.code] : marks.filter((c) => c !== o.code))} />
              )}
              {checked && <IconCheck size={16} />}
              <span>
                <strong className="num">{o.code}</strong> {o.customerName}
                <ul className="mb-items" aria-label={`O que vai no pedido ${o.code}`}>
                  {o.items.map((it, k) => (
                    <li key={k}>
                      <b className="num">{it.qty}x</b> {it.name}
                      {it.note && <em> ({it.note})</em>}
                    </li>
                  ))}
                </ul>
                {/* cobrança do iFood já traz o valor no texto */}
                <small>{orderPayment(o).text}{o.ifood && o.payment.channel !== "online" ? "" : `, ${money(o.totalCents)}`}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mb-volumes">
        Confira na bag: <strong>{volumes(orders)}</strong>
      </p>
      <dl className="mb-check-sum">
        {cash.length > 0 && (<><dt>Cobrar em dinheiro</dt><dd className="num">{money(sum(cash))}{change > 0 ? `, leve ${money(change)} de troco` : ""}</dd></>)}
        {card.length > 0 && (<><dt>Cobrar na maquininha</dt><dd className="num">{money(sum(card))}</dd></>)}
        {paid.length > 0 && (<><dt>Já pagos online</dt><dd className="num">{paid.length === 1 ? "1 pedido" : `${paid.length} pedidos`}, não cobrar</dd></>)}
      </dl>
      {checked ? (
        <p className="mb-note">Conferido às {hhmm(check!.checkedAt)}. A loja já vê que você saiu com {n === 1 ? "o pedido" : `os ${n} pedidos`}.</p>
      ) : (
        <>
          {error && <p className="cx-alert" role="alert">{error}</p>}
          <button
            type="button"
            className="cx-cta"
            disabled={!all || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const res = await fetch("/api/motoboy/conferencia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, pedidos: orders.map((o) => o.code) }) });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(body.erro ?? "Não foi possível registrar. Tente de novo.");
                onChecked(body.check);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Não foi possível registrar. Tente de novo.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Registrando…" : all ? `Recebi ${n === 1 ? "o pedido" : `os ${n} pedidos`} completos, vou sair` : "Marque cada pedido depois de conferir os itens"}
          </button>
        </>
      )}
    </section>
  );
}

/**
 * Localização do motoboy: só com permissão dele, só durante o turno. Nesta página web, o navegador envia a posição
 * enquanto ela estiver aberta e a tela ligada; com o celular bloqueado ou outro app na frente, o envio para.
 * Cada leitura vai para o servidor (no máximo a cada 15 s, ou antes se andou 50 m) e aparece no mapa da loja.
 */
function LocationShare({ active, token }: { active: boolean; token: string }) {
  const sent = useRef<{ at: number; lat: number; lng: number } | null>(null);
  const [sendErr, setSendErr] = useState(false);
  const send = (lat: number, lng: number, acc: number) => {
    const last = sent.current;
    const moved = last ? Math.hypot((lat - last.lat) * 111_000, (lng - last.lng) * 96_000) : Infinity;
    if (last && Date.now() - last.at < 15_000 && moved < 50) return;
    sent.current = { at: Date.now(), lat, lng };
    void fetch("/api/motoboy/local", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, lat, lng, acc }), keepalive: true })
      .then((r) => setSendErr(!r.ok))
      .catch(() => setSendErr(true));
  };
  const [state, setState] = useState<"off" | "asking" | "on" | "denied" | "unsupported">("off");
  const [fix, setFix] = useState<{ lat: number; lng: number; acc: number; at: string } | null>(null);
  const watch = useRef<number | null>(null);

  useEffect(() => () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
  }, []);

  const start = () => {
    if (!("geolocation" in navigator)) return setState("unsupported");
    setState("asking");
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        setState("on");
        send(p.coords.latitude, p.coords.longitude, Math.round(p.coords.accuracy));
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) });
      },
      (err) => setState(err.code === err.PERMISSION_DENIED ? "denied" : "off"),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
  };
  const stop = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    sent.current = null;
    setState("off");
    // apaga a última posição no painel da loja na hora
    void fetch("/api/motoboy/local", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, desligar: true }), keepalive: true }).catch(() => {});
  };

  return (
    <section className={`mb-gps mb-gps--${state}`} aria-live="polite">
      {state === "on" ? (
        <>
          <strong>Localização ligada</strong>
          <span>A loja vê onde você está enquanto esta página estiver aberta e a tela ligada. Se abrir o mapa ou bloquear o celular, o envio para até você voltar aqui. Última posição às {fix?.at}, precisão de {fix?.acc} m.</span>
          {sendErr && <span className="field-error">Sem internet agora: a posição vai de novo assim que voltar.</span>}
          <button type="button" className="link-btn" onClick={stop}>Desligar</button>
        </>
      ) : state === "denied" ? (
        <>
          <strong>Localização bloqueada</strong>
          <span>Libere a localização para este site nas configurações do navegador e toque em ligar de novo.</span>
          <button type="button" className="btn btn--sm" onClick={start}>Tentar de novo</button>
        </>
      ) : state === "unsupported" ? (
        <><strong>Este navegador não envia localização.</strong><span>Abra o link no Chrome ou no Safari.</span></>
      ) : (
        <>
          <strong>{active ? "Ligue a localização para a loja acompanhar a entrega" : "Localização desligada"}</strong>
          <span>Só durante o turno. Fora dele, nada é enviado.</span>
          <button type="button" className="btn btn--sm btn--strong" onClick={start} aria-busy={state === "asking"}>
            {state === "asking" ? "Pedindo permissão…" : "Ligar localização"}
          </button>
        </>
      )}
    </section>
  );
}
