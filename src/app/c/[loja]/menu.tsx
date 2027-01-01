"use client";

import { Fragment, useEffect, useState } from "react";
import { track } from "@/lib/track";
import Link from "next/link";
import { IconAlert, IconBag, IconImage, IconPlus } from "@/components/icons";
import { km, money } from "@/lib/money";
import { coverPhoto, logoPhoto, sheetPhoto, thumbPhoto } from "@/lib/img";
import type { Category, ComplementGroup, PizzaRules, Product } from "@/lib/types";
import { hhmm, whenLabel } from "@/lib/hours";
import type { StoreClock } from "@/lib/data/schedule";
import { useCart } from "./cart";
import { ProductSheet } from "@/components/product-sheet";
import { Sheet } from "@/components/sheet";
import { MadeWith } from "./made-with";
import { Roulette } from "./roulette";
import type { RouletteOffer } from "@/lib/data/roulette";
import { SacolaWhatsApp } from "./sacola-whatsapp";

export function Menu({ categories, products, complements, pizzaRules, clock, cover = null, logo = null, info = null, roulette = null, place = "" }: { place?: string; roulette?: RouletteOffer | null; info?: React.ReactNode; categories: Category[]; products: Product[]; complements: ComplementGroup[]; pizzaRules: PizzaRules; clock: StoreClock; cover?: string | null; logo?: string | null }) {
  const cart = useCart();
  // fechada sem agendamento: dá para ver o cardápio, mas não pedir
  const closed = !clock.open;
  const paused = closed && clock.manual?.state === "closed";
  const blocked = closed && (paused || !(clock.scheduling.enabled && clock.next));
  const [product, setProduct] = useState<Product | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [addrOpen, setAddrOpen] = useState(false);
  const visibleCats = categories.filter((c) => products.some((p) => p.categoryId === c.id));
  const minOk = cart.mode !== "delivery" || cart.subtotalCents >= cart.settings.minOrderCents;
  const outOfRange = cart.delivery && !cart.delivery.ok;
  const noAddress = cart.mode === "delivery" && !cart.address;
  const doc = { products, complements, pizzaRules };
  // as primeiras fotos aparecem sem rolar: não esperam o carregamento preguiçoso
  const eager = new Set(visibleCats.flatMap((c) => products.filter((p) => p.categoryId === c.id)).slice(0, 3).map((p) => p.id));
  // link curto de produto (…/calabresa) chega com ?p=<id>: abre o produto direto
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("p");
    const hit = id ? products.find((p) => p.id === id) : null;
    if (hit && hit.available && !blocked) setProduct(hit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (product) track("view_item", { valueCents: product.promoPriceCents ?? product.priceCents, items: [{ id: product.id, name: product.name, priceCents: product.promoPriceCents ?? product.priceCents }] });
  }, [product]);

  return (
    <>
      <header className="cx-hero">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cx-cover cx-cover--img" alt="" width={1600} height={800} fetchPriority="high" {...coverPhoto(cover)} />
        ) : (
          <div className="cx-cover" aria-hidden="true" />
        )}
        <div className="cx-id">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="cx-logo cx-logo--img" alt={`Logo da ${cart.store.name}`} width={160} height={160} {...logoPhoto(logo)} />
          ) : (
            <div className="cx-logo" aria-hidden="true">H</div>
          )}
          <div>
            <h1>{cart.store.name}</h1>
            <p>{[cart.store.tagline, place].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        <div className="cx-facts">
          {paused ? <span className="cx-pill cx-pill--off">Pedidos pausados agora</span> : closed ? <span className="cx-pill cx-pill--off">{clock.next ? `Fechado agora, abre ${whenLabel(clock.next.start)}` : "Fechado agora"}</span> : <span className="cx-pill">Aberto agora</span>}
          {cart.offers.delivery ? (
            <>
              <span>Entrega de {cart.bands[0].etaMin} a {cart.bands[cart.bands.length - 1].etaMin} min</span>
              <span>Mínimo para entrega {money(cart.settings.minOrderCents)}</span>
            </>
          ) : (
            <span>Só retirada na loja</span>
          )}
        </div>
        {closed && (
          <p className="cx-closed" role="status">
            {paused
              ? `A loja pausou os pedidos agora${clock.manual?.reason ? `: ${clock.manual.reason}` : ""}. ${pauseBack(clock)}`
              : blocked
              ? `A loja está fechada${clock.next ? ` e abre ${whenLabel(clock.next.start)}` : ""}. Os pedidos voltam no horário de funcionamento.`
              : `A loja está fechada agora. Você pode montar o pedido e, no pagamento, escolher se quer receber na abertura (${whenLabel(clock.next!.start)}) ou num horário agendado.`}
          </p>
        )}
        {cart.offers.delivery && cart.offers.pickup && (
          <div className="cx-mode" role="group" aria-label="Como receber">
            <button type="button" aria-pressed={cart.mode === "delivery"} onClick={() => cart.setMode("delivery")}>Entrega</button>
            <button type="button" aria-pressed={cart.mode === "retirada"} onClick={() => cart.setMode("retirada")}>Retirar na loja</button>
          </div>
        )}
        {cart.mode === "delivery" && (
          <div className={`cx-address${outOfRange ? " cx-address--bad" : ""}`}>
            <div>
              <strong>{cart.address?.text ?? "Informe o endereço"}</strong>
              {cart.delivery?.ok && (
                <span>{km(cart.delivery.distanceKm)} da loja, entrega {cart.delivery.feeCents ? money(cart.delivery.feeCents) : "grátis"}</span>
              )}
              {outOfRange && <span>Fora da área de entrega ({km(cart.delivery!.distanceKm)}). {cart.offers.pickup ? "Dá para retirar na loja." : ""}</span>}
            </div>
            <button type="button" className="cx-link" onClick={() => setAddrOpen(true)}>{cart.address ? "Trocar" : "Informar"}</button>
          </div>
        )}
      </header>
      {roulette && <Roulette offer={roulette} categoryNames={Object.fromEntries(categories.map((c) => [c.id, c.name]))} />}
      {paused && <PausePopup reason={clock.manual?.reason ?? ""} back={pauseBack(clock)} />}
      <SacolaWhatsApp />

      <nav className="cx-tabs" aria-label="Categorias">
        {visibleCats.map((c) => (
          <a key={c.id} href={`#${c.id}`}>{c.short}</a>
        ))}
      </nav>

      <main className="cx-menu">
        {visibleCats.map((c) => (
          <section key={c.id} id={c.id} aria-labelledby={`h-${c.id}`}>
            <h2 id={`h-${c.id}`}>{c.name}</h2>
            <ul>
              {products.filter((p) => p.categoryId === c.id).map((p) => (
                <li key={p.id}>
                  <button type="button" className="cx-item" disabled={!p.available || blocked} onClick={() => setProduct(p)}>
                    <span className="cx-item-text">
                      <strong>{p.name}</strong>
                      <span>{p.description}</span>
                      <span className="cx-price num">
                        {p.promoPriceCents !== null && <s>{money(p.priceCents)}</s>}
                        {money(p.promoPriceCents ?? p.priceCents)}
                        {!p.available && <em>Esgotado hoje</em>}
                      </span>
                    </span>
                    <span className="cx-thumb" aria-hidden="true">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.imageUrl ? <img alt="" width={160} height={160} loading={eager.has(p.id) ? "eager" : "lazy"} decoding="async" {...thumbPhoto(p.imageUrl)} /> : <IconImage size={16} />}
                      <span className="cx-add"><IconPlus size={16} /></span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {info}
        <MadeWith slug={cart.store.slug} />
      </main>

      {cart.count > 0 && (
        <div className="cx-bagbar">
          <button type="button" className="cx-cta" onClick={() => setBagOpen(true)}>
            <IconBag size={18} />
            <span>Ver sacola, {cart.count} {cart.count === 1 ? "item" : "itens"}</span>
            <span className="num">{money(cart.totalCents)}</span>
          </button>
        </div>
      )}

      {product && (
        <ProductSheet key={product.id} product={product} doc={doc} onClose={() => setProduct(null)} onSubmit={(line, qty, pick) => cart.add({ ...line, qty, pick })} />
      )}

      <Sheet
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        title="Sua sacola"
        footer={
          <>
            {!minOk && <p className="cx-warn">Faltam {money(cart.settings.minOrderCents - cart.subtotalCents)} para o mínimo de entrega.{cart.offers.pickup ? " Ou retire na loja, sem mínimo." : ""}</p>}
            {outOfRange && <p className="cx-warn">Endereço fora da área de entrega. Troque o endereço{cart.offers.pickup ? " ou escolha retirar na loja" : ""}.</p>}
            {noAddress && (
              <button type="button" className="cx-link" onClick={() => { setBagOpen(false); setAddrOpen(true); }}>
                Informe o endereço de entrega para continuar
              </button>
            )}
            {noAddress && cart.offers.pickup && (
              <button type="button" className="cx-link" onClick={() => cart.setMode("retirada")}>
                Ou retire na loja, sem taxa
              </button>
            )}
            {minOk && !outOfRange && !noAddress ? (
              <Link className="cx-cta" href={`/c/${cart.store.slug}/pagamento`}>
                <span>Continuar para o pagamento</span>
                <span className="num">{money(cart.totalCents)}</span>
              </Link>
            ) : (
              <button type="button" className="cx-cta" disabled>Continuar para o pagamento</button>
            )}
          </>
        }
      >
        {cart.offers.delivery && cart.offers.pickup && (
          <div className="cx-mode cx-mode-bag" role="group" aria-label="Como receber">
            <button type="button" aria-pressed={cart.mode === "delivery"} onClick={() => cart.setMode("delivery")}>Entrega</button>
            <button type="button" aria-pressed={cart.mode === "retirada"} onClick={() => cart.setMode("retirada")}>Retirar na loja</button>
          </div>
        )}
        <ul className="cx-lines">
          {cart.lines.map((l) => (
            <li key={l.key}>
              <div>
                <strong>{l.name}</strong>
                {l.detail && <span>{l.detail}</span>}
                <span className="num">{money(l.unitCents * l.qty)}</span>
              </div>
              <div className="cx-qty">
                <button type="button" onClick={() => cart.setQty(l.key, l.qty - 1)} aria-label={`Tirar um ${l.name}`}>−</button>
                <span className="num" aria-live="polite">{l.qty}</span>
                <button type="button" onClick={() => cart.setQty(l.key, l.qty + 1)} aria-label={`Mais um ${l.name}`}>+</button>
              </div>
            </li>
          ))}
        </ul>
        <Totals />
      </Sheet>

      <AddressSheet key={cart.addressDraft} open={addrOpen} onClose={() => setAddrOpen(false)} />
    </>
  );
}

export function Totals({ discounts = [], totalCents }: { discounts?: { label: string; cents: number }[]; totalCents?: number }) {
  const cart = useCart();
  return (
    <dl className="cx-totals num">
      <dt>Subtotal</dt>
      <dd>{money(cart.subtotalCents)}</dd>
      {cart.mode === "delivery" ? (
        <>
          <dt>Entrega{cart.delivery?.ok ? `, ${km(cart.delivery.distanceKm)}` : ""}</dt>
          <dd>{cart.delivery?.ok ? (cart.delivery.feeCents ? money(cart.delivery.feeCents) : "grátis") : "—"}</dd>
        </>
      ) : (
        <>
          <dt>Retirada na loja</dt>
          <dd>grátis</dd>
        </>
      )}
      {discounts.filter((d) => d.cents > 0).map((d) => (
        <Fragment key={d.label}>
          <dt>{d.label}</dt>
          <dd>-{money(d.cents)}</dd>
        </Fragment>
      ))}
      <dt className="cx-total">Total</dt>
      <dd className="cx-total">{money(totalCents ?? cart.totalCents)}</dd>
    </dl>
  );
}

function AddressSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cart = useCart();
  const [text, setText] = useState(cart.address?.text ?? cart.addressDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Endereço de entrega">
      <form
        className="cx-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          setError(null);
          // a distância pela rua é calculada no servidor (Google Maps), com cache por endereço
          try {
            const res = await fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: cart.store.slug, endereco: text }) });
            const body = (await res.json().catch(() => ({}))) as { km?: number; endereco?: string; erro?: string };
            if (!res.ok || typeof body.km !== "number") throw new Error(body.erro ?? "Não conseguimos calcular a distância. Tente de novo.");
            cart.setAddress({ text: text.trim(), km: body.km, found: body.endereco });
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Não conseguimos calcular a distância. Tente de novo.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="cx-field">
          <span>Rua, número e bairro</span>
          <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="street-address" required />
        </label>
        <p className="cx-help"><IconAlert size={14} /> A taxa é calculada pela distância da rota, da loja até você. Informe rua, número e bairro.</p>
        {error && <p className="cx-alert" role="alert">{error}</p>}
        <button type="submit" className="cx-cta" aria-busy={busy} disabled={busy}>
          {busy ? "Calculando a rota…" : "Usar este endereço"}
        </button>
      </form>
    </Sheet>
  );
}

/** Loja pausada pelo quadro: aviso piscando por 15 s, com o motivo que o lojista escreveu. */
/** Quando os pedidos voltam: na hora marcada da pausa curta, ou na próxima abertura quando fechou no turno. */
function pauseBack(c: StoreClock) {
  const until = c.manual?.until ?? null;
  if (until && until - Date.now() <= 61 * 60_000) return `Os pedidos voltam às ${hhmm(until)}.`;
  if (c.next) return `Os pedidos voltam ${whenLabel(c.next.start)}.`;
  return "Os pedidos voltam logo.";
}

function PausePopup({ reason, back }: { reason: string; back: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setOpen(false), 15000);
    return () => window.clearTimeout(id);
  }, []);
  if (!open) return null;
  return (
    <div className="cx-pause" role="alertdialog" aria-labelledby="pause-title" aria-describedby="pause-text">
      <div className="cx-pause-card">
        <p id="pause-title" className="cx-pause-title">Pedidos pausados</p>
        <p id="pause-text">{reason || "A loja pausou os pedidos por alguns minutos."}</p>
        <p className="cx-pause-small">{back} Você pode olhar o cardápio enquanto isso.</p>
        <button type="button" className="cx-cta" onClick={() => setOpen(false)}><span>Entendi</span></button>
        <span className="cx-pause-bar" aria-hidden="true" />
      </div>
    </div>
  );
}
