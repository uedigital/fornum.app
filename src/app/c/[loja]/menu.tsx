"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconAlert, IconBag, IconImage, IconPlus } from "@/components/icons";
import { km, money } from "@/lib/money";
import { mockRouteDistance } from "@/lib/delivery";
import type { Category, ComplementGroup, Product } from "@/lib/types";
import { useCart } from "./cart";
import { Sheet } from "./sheet";
import { MadeWith } from "./made-with";

export function Menu({ categories, products, complements }: { categories: Category[]; products: Product[]; complements: ComplementGroup[] }) {
  const cart = useCart();
  const closed = useSearchParams().get("estado") === "fechada";
  const [product, setProduct] = useState<Product | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [addrOpen, setAddrOpen] = useState(false);
  const visibleCats = categories.filter((c) => products.some((p) => p.categoryId === c.id));
  const minOk = cart.subtotalCents >= cart.settings.minOrderCents;
  const outOfRange = cart.delivery && !cart.delivery.ok;

  return (
    <>
      <header className="cx-hero">
        <div className="cx-cover" aria-hidden="true"><IconImage size={22} /><span>Foto de capa</span></div>
        <div className="cx-id">
          <div className="cx-logo" aria-hidden="true">H</div>
          <div>
            <h1>{cart.store.name}</h1>
            <p>{cart.store.tagline}</p>
          </div>
        </div>
        <div className="cx-facts">
          {closed ? <span className="cx-pill cx-pill--off">Fechado agora, abre às 18:30</span> : <span className="cx-pill">Aberto agora</span>}
          <span>Entrega de {cart.bands[0].etaMin} a {cart.bands[cart.bands.length - 1].etaMin} min</span>
          <span>Pedido mínimo {money(cart.settings.minOrderCents)}</span>
        </div>
        <div className="cx-mode" role="group" aria-label="Como receber">
          <button type="button" aria-pressed={cart.mode === "delivery"} onClick={() => cart.setMode("delivery")}>Entrega</button>
          <button type="button" aria-pressed={cart.mode === "retirada"} onClick={() => cart.setMode("retirada")}>Retirar na loja</button>
        </div>
        {cart.mode === "delivery" && (
          <div className={`cx-address${outOfRange ? " cx-address--bad" : ""}`}>
            <div>
              <strong>{cart.address?.text ?? "Informe o endereço"}</strong>
              {cart.delivery?.ok && (
                <span>{km(cart.delivery.distanceKm)} da loja, entrega {cart.delivery.feeCents ? money(cart.delivery.feeCents) : "grátis"}</span>
              )}
              {outOfRange && <span>Fora da área de entrega ({km(cart.delivery!.distanceKm)}). Dá para retirar na loja.</span>}
            </div>
            <button type="button" className="cx-link" onClick={() => setAddrOpen(true)}>Trocar</button>
          </div>
        )}
      </header>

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
                  <button type="button" className="cx-item" disabled={!p.available || closed} onClick={() => setProduct(p)}>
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
                      <IconImage size={16} />
                      <span className="cx-add"><IconPlus size={16} /></span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <MadeWith />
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
        <ProductSheet
          key={product.id}
          product={product}
          pizzas={products.filter((x) => x.isPizza && x.available && x.categoryId !== "combos" && x.id !== product.id)}
          complements={complements}
          onClose={() => setProduct(null)}
        />
      )}

      <Sheet
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        title="Sua sacola"
        footer={
          <>
            {!minOk && <p className="cx-warn">Faltam {money(cart.settings.minOrderCents - cart.subtotalCents)} para o pedido mínimo.</p>}
            {outOfRange && <p className="cx-warn">Endereço fora da área de entrega. Troque o endereço ou escolha retirar na loja.</p>}
            {minOk && !outOfRange ? (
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

      <AddressSheet open={addrOpen} onClose={() => setAddrOpen(false)} />
    </>
  );
}

export function Totals() {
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
      <dt className="cx-total">Total</dt>
      <dd className="cx-total">{money(cart.totalCents)}</dd>
    </dl>
  );
}

function ProductSheet({ product, pizzas, complements, onClose }: { product: Product; pizzas: Product[]; complements: ComplementGroup[]; onClose: () => void }) {
  const cart = useCart();
  const [qty, setQty] = useState(1);
  const [half, setHalf] = useState<string>("");
  const [opts, setOpts] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const price = (p: Product) => p.promoPriceCents ?? p.priceCents;
  const second = pizzas.find((p) => p.id === half);
  const base = second ? Math.max(price(product), price(second)) : price(product);
  const allOpts = complements.flatMap((g) => g.options);
  const extras = opts.reduce((t, id) => t + (allOpts.find((o) => o.id === id)?.priceCents ?? 0), 0);
  const unit = base + extras;
  const detail = [second && `meia ${product.name}, meia ${second.name}`, ...opts.map((id) => allOpts.find((o) => o.id === id)?.name), note && `obs: ${note}`]
    .filter(Boolean)
    .join("; ");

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
              cart.add({ name: second ? `Pizza meia a meia` : product.name, detail: detail || undefined, qty, unitCents: unit });
              onClose();
            }}
          >
            <span>Adicionar</span>
            <span className="num">{money(unit * qty)}</span>
          </button>
        </div>
      }
    >
      <div className="cx-photo" aria-hidden="true"><IconImage size={22} /><span>Foto da pizza</span></div>
      <p className="cx-desc">{product.description}</p>
      {product.isPizza && product.categoryId !== "combos" && (
        <>
          <label className="cx-field">
            <span>Meia a meia</span>
            <select value={half} onChange={(e) => setHalf(e.target.value)}>
              <option value="">Pizza inteira de {product.name}</option>
              {pizzas.map((p) => (
                <option key={p.id} value={p.id}>Metade {p.name}, {money(price(p))}</option>
              ))}
            </select>
            {second && <small>Cobramos pela metade mais cara: {money(base)}.</small>}
          </label>
          {complements.map((g) => (
            <fieldset key={g.id} className="cx-group">
              <legend>{g.name} <span>opcional</span></legend>
              {g.options.map((o) => (
                <label key={o.id} className="cx-opt">
                  <input type="checkbox" checked={opts.includes(o.id)} onChange={(e) => setOpts(e.target.checked ? [...opts, o.id] : opts.filter((x) => x !== o.id))} />
                  <span>{o.name}</span>
                  <span className="num">+{money(o.priceCents)}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </>
      )}
      <label className="cx-field">
        <span>Alguma observação?</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: cortar em 8 fatias" maxLength={120} />
      </label>
    </Sheet>
  );
}

function AddressSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cart = useCart();
  const [text, setText] = useState(cart.address?.text ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="Endereço de entrega">
      <form
        className="cx-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          // no sistema real: geocodifica e calcula a rota no Google Maps (com cache por endereço)
          window.setTimeout(() => {
            cart.setAddress({ text: text.trim(), km: mockRouteDistance(text) });
            setBusy(false);
            onClose();
          }, 500);
        }}
      >
        <label className="cx-field">
          <span>Rua, número e bairro</span>
          <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="street-address" required />
        </label>
        <p className="cx-help"><IconAlert size={14} /> A taxa é calculada pela distância da rota até a loja. Teste “Campo Bom” para ver um endereço fora da área.</p>
        <button type="submit" className="cx-cta" aria-busy={busy} disabled={busy}>
          {busy ? "Calculando a rota…" : "Usar este endereço"}
        </button>
      </form>
    </Sheet>
  );
}
