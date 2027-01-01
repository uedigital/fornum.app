"use client";

// Popup do produto, o mesmo no cardápio do cliente e no painel (Novo pedido e Mesas).
// O preço sai sempre de priceLine, a mesma conta que o servidor refaz.

import { useState } from "react";
import { IconImage } from "@/components/icons";
import { Kbd } from "@/components/kbd";
import { Sheet } from "@/components/sheet";
import { sheetPhoto } from "@/lib/img";
import { priceLine, type MenuDoc, type MenuPick, type PricedLine } from "@/lib/menu-price";
import { money } from "@/lib/money";
import { activeCrusts, pizzaPrice } from "@/lib/pizza";
import type { ComplementGroup, Crust, Product } from "@/lib/types";
import "@/app/c/[loja]/cliente.css";

type Doc = Omit<MenuDoc, "categories">;

interface Props {
  product: Product;
  doc: Doc;
  onClose: () => void;
  onSubmit: (line: PricedLine, qty: number, pick: MenuPick) => void;
  /** item já adicionado, reaberto para editar */
  initial?: { pick: MenuPick; qty: number };
  /** no painel: janela própria, preço à vista, quantidade também no combo e atalho Enter */
  panel?: boolean;
}

export function ProductSheet(props: Props) {
  return props.product.combo ? <ComboSheet {...props} /> : <ItemSheet {...props} />;
}

/** Enter adiciona, menos quando o foco está num campo de texto, lista ou botão (que têm o próprio Enter). */
function enterAdds(submit: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.repeat) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl && (e.target as HTMLElement).matches("button, a, select, textarea, input:not([type=checkbox]):not([type=radio])")) return;
    e.preventDefault();
    submit();
  };
}

const sheetProps = (panel: boolean | undefined, submit: () => void) =>
  panel ? { className: "product-pop", portal: true, focusSelf: true, onKeyDown: enterAdds(submit) } : {};

function Qty({ qty, setQty }: { qty: number; setQty: (n: number) => void }) {
  // o clique não leva o foco: Enter depois de mexer na quantidade continua adicionando
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div className="cx-qty">
      <button type="button" onMouseDown={keep} onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Diminuir quantidade">−</button>
      <span className="num" aria-live="polite">{qty}</span>
      <button type="button" onMouseDown={keep} onClick={() => setQty(qty + 1)} aria-label="Aumentar quantidade">+</button>
    </div>
  );
}

function AddButton({ label, cents, panel, onClick }: { label: string; cents: number; panel?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="cx-cta" aria-keyshortcuts={panel ? "Enter" : undefined} onClick={onClick}>
      <span>{label}</span>
      <span className="num">{money(cents)}</span>
      {panel && <Kbd>Enter</Kbd>}
    </button>
  );
}

function Photo({ product }: { product: Product }) {
  return product.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="cx-photo cx-photo--img" alt={product.name} width={900} height={900} {...sheetPhoto(product.imageUrl)} />
  ) : (
    <div className="cx-photo" aria-hidden="true"><IconImage size={22} /><span>Sem foto</span></div>
  );
}

const PanelPrice = ({ product }: { product: Product }) => <p className="cx-price num">{money(product.promoPriceCents ?? product.priceCents)}</p>;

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

function ItemSheet({ product, doc, onClose, onSubmit, initial, panel }: Props) {
  const rules = doc.pizzaRules;
  const pizzas = doc.products.filter((x) => x.isPizza && !x.combo && x.available && x.id !== product.id && x.categoryId !== "doces");
  const groups = doc.complements.filter((g) => product.complementGroupIds.includes(g.id));
  const crusts = activeCrusts(rules);
  // ao editar, o que saiu do cardápio não volta marcado
  const was = initial?.pick.kind === "item" ? initial.pick : undefined;
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [flavors, setFlavors] = useState<string[]>(() => [product.id, ...(was?.flavors ?? []).filter((id) => pizzas.some((p) => p.id === id))]);
  const [crust, setCrust] = useState(() => (crusts.some((c) => c.id === was?.crust) ? was!.crust! : ""));
  const [opts, setOpts] = useState<string[]>(() => (was?.options ?? []).filter((id) => groups.some((g) => g.options.some((o) => o.id === id))));
  const [note, setNote] = useState(was?.note ?? "");
  const chosen = flavors.map((id) => (id === product.id ? product : pizzas.find((p) => p.id === id)!)).filter(Boolean);
  const base = product.isPizza ? pizzaPrice(chosen, rules.pricing) : product.promoPriceCents ?? product.priceCents;
  const pick: MenuPick = { kind: "item", productId: product.id, flavors: product.isPizza ? flavors : undefined, crust: crust || null, options: opts, note };
  const line = priceLine(doc, pick);
  const unit = typeof line === "string" ? 0 : line.unitCents;
  const submit = () => {
    if (typeof line === "string") return;
    onSubmit(line, qty, pick);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={product.name}
      {...sheetProps(panel, submit)}
      footer={
        <>
          {typeof line === "string" && <p className="cx-warn" role="alert">{line}</p>}
          <div className="cx-add-row">
            <Qty qty={qty} setQty={setQty} />
            <AddButton label={initial ? "Salvar" : "Adicionar"} cents={unit * qty} panel={panel} onClick={submit} />
          </div>
        </>
      }
    >
      <Photo product={product} />
      <p className="cx-desc">{product.description}</p>
      {panel && <PanelPrice product={product} />}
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
      <ComplementGroups groups={groups} value={opts} onChange={setOpts} />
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
            <legend>{g.name} <span>opcional, escolha até {g.max}</span></legend>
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

function ComboSheet({ product, doc, onClose, onSubmit, initial, panel }: Props) {
  const combo = product.combo!;
  const was = initial?.pick.kind === "combo" ? initial.pick : undefined;
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const groups = doc.complements.filter((g) => product.complementGroupIds.includes(g.id));
  const [pizzas, setPizzas] = useState<string[]>(Array.from({ length: combo.pizzas }, (_, i) => combo.flavorOptions.find((o) => o.id === was?.pizzas[i])?.id ?? ""));
  const [drinkSel, setDrinkSel] = useState<string[]>(Array.from({ length: combo.drinks }, (_, i) => combo.drinkOptions.find((o) => o === was?.drinks[i]) ?? ""));
  const [opts, setOpts] = useState<string[]>(() => (was?.options ?? []).filter((id) => groups.some((g) => g.options.some((o) => o.id === id))));
  const [tried, setTried] = useState(false);
  const pick: MenuPick = { kind: "combo", productId: product.id, pizzas, drinks: drinkSel, options: opts };
  const line = priceLine(doc, pick);
  // enquanto falta escolher, mostra o preço base com os adicionais
  const unit = typeof line === "string" ? (product.promoPriceCents ?? product.priceCents) + groups.flatMap((g) => g.options).filter((o) => opts.includes(o.id)).reduce((t, o) => t + o.priceCents, 0) : line.unitCents;
  const missingPizza = pizzas.findIndex((x) => !x);
  const missingDrink = drinkSel.findIndex((x) => !x);
  const submit = () => {
    setTried(true);
    if (missingPizza >= 0 || missingDrink >= 0) return;
    if (typeof line === "string") return;
    onSubmit(line, qty, pick);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={product.name}
      {...sheetProps(panel, submit)}
      footer={
        <>
          {tried && missingPizza >= 0 && <p className="cx-warn">Escolha o sabor da pizza {missingPizza + 1}.</p>}
          {tried && missingPizza < 0 && missingDrink >= 0 && <p className="cx-warn">Escolha o refri.</p>}
          {panel ? (
            <div className="cx-add-row">
              <Qty qty={qty} setQty={setQty} />
              <AddButton label={initial ? "Salvar" : "Adicionar"} cents={unit * qty} panel onClick={submit} />
            </div>
          ) : (
            <AddButton label="Adicionar combo" cents={unit} onClick={submit} />
          )}
        </>
      }
    >
      {panel && <Photo product={product} />}
      <p className="cx-desc">{product.description}</p>
      {panel && <PanelPrice product={product} />}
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
