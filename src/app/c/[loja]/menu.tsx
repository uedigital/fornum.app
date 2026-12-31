"use client";

import { Fragment, useEffect, useState } from "react";
import { track } from "@/lib/track";
import Link from "next/link";
import { IconAlert, IconBag, IconImage, IconPlus } from "@/components/icons";
import { km, money } from "@/lib/money";
import { coverPhoto, logoPhoto, sheetPhoto, thumbPhoto } from "@/lib/img";
import type { Category, ComplementGroup, Crust, PizzaRules, Product } from "@/lib/types";
import { activeCrusts, pizzaPrice } from "@/lib/pizza";
import { priceLine, type MenuDoc, type MenuPick } from "@/lib/menu-price";
import { hhmm, whenLabel } from "@/lib/hours";
import type { StoreClock } from "@/lib/data/schedule";
import { useCart } from "./cart";
import { Sheet } from "./sheet";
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

      {product && product.combo && <ComboSheet key={product.id} product={product} complements={complements} doc={doc} onClose={() => setProduct(null)} />}
      {product && !product.combo && (
        <ProductSheet
          key={product.id}
          product={product}
          pizzas={products.filter((x) => x.isPizza && x.available && x.id !== product.id && x.categoryId !== "doces")}
          complements={complements}
          rules={pizzaRules}
          doc={doc}
          onClose={() => setProduct(null)}
        />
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

function FlavorPicker({
  label,
  fixed,
  pool,
  max,
  value,
  onChange,
}: {
  label: string;
  fixed?: Product;
  pool: Product[];
  max: number;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [adding, setAdding] = useState("");
  const chosen = value.map((id) => pool.find((p) => p.id === id) ?? (fixed?.id === id ? fixed : undefined)).filter(Boolean) as Product[];
  const n = chosen.length;
  const left = max - n;
  const options = pool.filter((p) => !value.includes(p.id));
  return (
    <fieldset className="cx-group">
      <legend>
        {label} <span>{max === 1 ? "1 sabor" : `até ${max} sabores`}</span>
      </legend>
      <ul className="cx-flavors">
        {chosen.map((f) => (
          <li key={f.id}>
            {n > 1 && <span className="cx-frac num">1/{n}</span>}
            <span className="cx-fl-name">{f.name}</span>
            {f.id !== fixed?.id && (
              <button type="button" className="cx-link" onClick={() => onChange(value.filter((x) => x !== f.id))} aria-label={`Tirar ${f.name}`}>Tirar</button>
            )}
          </li>
        ))}
      </ul>
      {left > 0 && options.length > 0 && (
        <label className="cx-field">
          <span className="sr-only">{n === 0 ? "Escolher sabor" : "Adicionar outro sabor"}</span>
          <select
            value={adding}
            onChange={(e) => {
              if (!e.target.value) return;
              onChange([...value, e.target.value]);
              setAdding("");
            }}
          >
            <option value="">{n === 0 ? "Escolher sabor" : `Adicionar mais um sabor (faltam ${left})`}</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>{p.name}, {money(p.promoPriceCents ?? p.priceCents)}</option>
            ))}
          </select>
        </label>
      )}
    </fieldset>
  );
}

function CrustPicker({ crusts, value, onChange, name }: { crusts: Crust[]; value: string; onChange: (id: string) => void; name: string }) {
  if (crusts.length === 0) return null;
  return (
    <fieldset className="cx-group">
      <legend>Borda <span>opcional</span></legend>
      <label className="cx-opt" data-checked={value === "" || undefined}>
        <input type="radio" name={name} checked={value === ""} onChange={() => onChange("")} />
        <span>Sem borda recheada</span>
      </label>
      {crusts.map((c) => (
        <label key={c.id} className="cx-opt" data-checked={value === c.id || undefined}>
          <input type="radio" name={name} checked={value === c.id} onChange={() => onChange(c.id)} />
          <span>Borda de {c.name.toLowerCase()}</span>
          <span className="num">+{money(c.priceCents)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function ProductSheet({ product, pizzas, complements, rules, doc, onClose }: { product: Product; pizzas: Product[]; complements: ComplementGroup[]; rules: PizzaRules; doc: Omit<MenuDoc, "categories">; onClose: () => void }) {
  const cart = useCart();
  const [qty, setQty] = useState(1);
  const [flavors, setFlavors] = useState<string[]>([product.id]);
  const [crust, setCrust] = useState("");
  const [opts, setOpts] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const crusts = activeCrusts(rules);
  const chosen = flavors.map((id) => (id === product.id ? product : pizzas.find((p) => p.id === id)!)).filter(Boolean);
  const base = product.isPizza ? pizzaPrice(chosen, rules.pricing) : product.promoPriceCents ?? product.priceCents;
  const pick: MenuPick = { kind: "item", productId: product.id, flavors: product.isPizza ? flavors : undefined, crust: crust || null, options: opts, note };
  const line = priceLine(doc, pick);
  const unit = typeof line === "string" ? 0 : line.unitCents;

  return (
    <Sheet
      open
      onClose={onClose}
      title={product.name}
      footer={
        <div className="cx-add-row">
          <div className="cx-qty">
            <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Diminuir quantidade">−</button>
            <span className="num" aria-live="polite">{qty}</span>
            <button type="button" onClick={() => setQty(qty + 1)} aria-label="Aumentar quantidade">+</button>
          </div>
          <button
            type="button"
            className="cx-cta"
            onClick={() => {
              if (typeof line === "string") return;
              cart.add({ ...line, qty, pick });
              onClose();
            }}
          >
            <span>Adicionar</span>
            <span className="num">{money(unit * qty)}</span>
          </button>
        </div>
      }
    >
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="cx-photo cx-photo--img" alt={product.name} width={900} height={900} {...sheetPhoto(product.imageUrl)} />
      ) : (
        <div className="cx-photo" aria-hidden="true"><IconImage size={22} /><span>Sem foto</span></div>
      )}
      <p className="cx-desc">{product.description}</p>
      {product.isPizza && (
        <>
          {rules.maxFlavors > 1 && (
            <>
              <FlavorPicker label="Sabores" fixed={product} pool={pizzas} max={rules.maxFlavors} value={flavors} onChange={setFlavors} />
              {chosen.length > 1 && (
                <p className="cx-help">
                  {rules.pricing === "mais_cara" ? "Cobramos pelo sabor mais caro" : "Cobramos a média dos sabores"}: {money(base)}.
                </p>
              )}
            </>
          )}
          <CrustPicker crusts={crusts} value={crust} onChange={setCrust} name={`borda-${product.id}`} />
        </>
      )}
      <ComplementGroups groups={complements.filter((g) => product.complementGroupIds.includes(g.id))} value={opts} onChange={setOpts} />
      <label className="cx-field">
        <span>Alguma observação?</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: cortar em 8 fatias" maxLength={120} />
      </label>
    </Sheet>
  );
}

function ComplementGroups({ groups, value, onChange }: { groups: ComplementGroup[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <>
      {groups.map((g) => {
        const picked = g.options.filter((o) => value.includes(o.id)).length;
        return (
          <fieldset key={g.id} className="cx-group">
            <legend>{g.name} <span>opcional, até {g.max}</span></legend>
            {g.options.map((o) => {
              const on = value.includes(o.id);
              return (
                <label key={o.id} className="cx-opt" data-checked={on || undefined}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && picked >= g.max}
                    onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))}
                  />
                  <span>{o.name}</span>
                  <span className="num">+{money(o.priceCents)}</span>
                </label>
              );
            })}
          </fieldset>
        );
      })}
    </>
  );
}

function ComboSheet({ product, complements, doc, onClose }: { product: Product; complements: ComplementGroup[]; doc: Omit<MenuDoc, "categories">; onClose: () => void }) {
  const cart = useCart();
  const combo = product.combo!;
  const groups = complements.filter((g) => product.complementGroupIds.includes(g.id));
  const [pizzas, setPizzas] = useState<string[]>(Array.from({ length: combo.pizzas }, () => ""));
  const [drinkSel, setDrinkSel] = useState<string[]>(Array.from({ length: combo.drinks }, () => ""));
  const [opts, setOpts] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const pick: MenuPick = { kind: "combo", productId: product.id, pizzas, drinks: drinkSel, options: opts };
  const line = priceLine(doc, pick);
  // enquanto falta escolher, mostra o preço base com os adicionais
  const unit = typeof line === "string" ? (product.promoPriceCents ?? product.priceCents) + groups.flatMap((g) => g.options).filter((o) => opts.includes(o.id)).reduce((t, o) => t + o.priceCents, 0) : line.unitCents;
  const missingPizza = pizzas.findIndex((x) => !x);
  const missingDrink = drinkSel.findIndex((x) => !x);

  return (
    <Sheet
      open
      onClose={onClose}
      title={product.name}
      footer={
        <>
          {tried && missingPizza >= 0 && <p className="cx-warn">Escolha o sabor da pizza {missingPizza + 1}.</p>}
          {tried && missingPizza < 0 && missingDrink >= 0 && <p className="cx-warn">Escolha o refri.</p>}
          <button
            type="button"
            className="cx-cta"
            onClick={() => {
              setTried(true);
              if (missingPizza >= 0 || missingDrink >= 0) return;
              if (typeof line === "string") return;
              cart.add({ ...line, qty: 1, pick });
              onClose();
            }}
          >
            <span>Adicionar combo</span>
            <span className="num">{money(unit)}</span>
          </button>
        </>
      }
    >
      <p className="cx-desc">{product.description}</p>
      {combo.fixed && combo.fixed.length > 0 && (
        <ul className="cx-flavors">
          {combo.fixed.map((f) => <li key={f}><span className="cx-fl-name">{f}</span></li>)}
        </ul>
      )}
      {pizzas.map((sel, i) => (
        <fieldset key={i} className="cx-group cx-combo-pizza">
          <legend>{combo.pizzas > 1 ? `Pizza ${i + 1}` : "Sua pizza"} <span>obrigatório</span></legend>
          {combo.flavorOptions.map((o) => (
            <label key={o.id} className="cx-opt" data-checked={sel === o.id || undefined}>
              <input type="radio" name={`combo-${product.id}-${i}`} checked={sel === o.id} onChange={() => setPizzas(pizzas.map((x, j) => (j === i ? o.id : x)))} />
              <span>{o.name}</span>
              {o.extraCents > 0 && <span className="num">+{money(o.extraCents)}</span>}
            </label>
          ))}
        </fieldset>
      ))}
      {drinkSel.map((d, i) => (
        <fieldset key={i} className="cx-group">
          <legend>{combo.drinks > 1 ? `Refri ${i + 1}` : "Seu refri"} <span>obrigatório</span></legend>
          {combo.drinkOptions.map((name) => (
            <label key={name} className="cx-opt" data-checked={d === name || undefined}>
              <input type="radio" name={`refri-${product.id}-${i}`} checked={d === name} onChange={() => setDrinkSel(drinkSel.map((x, j) => (j === i ? name : x)))} />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <ComplementGroups groups={groups} value={opts} onChange={setOpts} />
    </Sheet>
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
