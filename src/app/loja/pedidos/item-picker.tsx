"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { IconPlus, IconSearch } from "@/components/icons";
import { Kbd, typing } from "@/components/kbd";
import { priceLine, type MenuDoc, type MenuPick, type PricedLine } from "@/lib/menu-price";
import { money } from "@/lib/money";
import { activeCrusts } from "@/lib/pizza";
import type { Product } from "@/lib/types";

/** Item montado na tela, usado no pedido por telefone/balcão e na rodada da mesa. */
export interface Line extends PricedLine {
  key: string;
  qty: number;
  pick: MenuPick;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista do cardápio com busca; ao escolher, monta o item (sabores, borda, adicionais, combo). */
export function ItemPicker({ menu, onAdd }: { menu: MenuDoc; onAdd: (l: Line) => void }) {
  const available = menu.products.filter((p) => p.available);
  const cats = [...menu.categories].sort((a, b) => a.position - b.position).filter((c) => available.some((p) => p.categoryId === c.id));
  const [cat, setCat] = useState(cats[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Product | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
      e.preventDefault();
      search.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const term = fold(q.trim());
  const shown = term ? available.filter((p) => fold(`${p.name} ${p.description}`).includes(term)) : available.filter((p) => p.categoryId === cat);

  return (
    <section className="no-picker" aria-label="Itens do cardápio">
      <div className="picker-search">
        <IconSearch size={16} />
        <input ref={search} id="picker-q" className="input" type="search" aria-keyshortcuts="/" title="Atalho: /" placeholder="Buscar pelo nome do produto" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
        {!q && <Kbd>/</Kbd>}
      </div>
      {!term && (
        <div className="picker-cats" role="group" aria-label="Categorias">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setOpen(null); }}>{c.short}</button>
          ))}
        </div>
      )}
      <ul className="no-products">
        {shown.map((p) => (
          <li key={p.id} className={open?.id === p.id ? "is-open" : undefined}>
            <button type="button" className="no-product" aria-expanded={open?.id === p.id} onClick={() => setOpen(open?.id === p.id ? null : p)}>
              <span>{p.name}</span>
              <span className="num">{money(p.promoPriceCents ?? p.priceCents)}</span>
            </button>
            {open?.id === p.id && <Builder key={p.id} menu={menu} product={p} onAdd={(l) => { onAdd(l); setOpen(null); }} />}
          </li>
        ))}
        {shown.length === 0 && <li className="muted">Nada encontrado.</li>}
      </ul>
    </section>
  );
}

function Builder({ menu, product, onAdd }: { menu: MenuDoc; product: Product; onAdd: (l: Line) => void }) {
  const pool = useMemo(() => menu.products.filter((p) => p.isPizza && !p.combo && p.available && p.categoryId !== "doces" && p.id !== product.id), [menu, product]);
  const crusts = activeCrusts(menu.pizzaRules);
  const groups = menu.complements.filter((g) => product.complementGroupIds.includes(g.id));
  const [flavors, setFlavors] = useState<string[]>([]);
  const [crust, setCrust] = useState("");
  const [opts, setOpts] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);
  const combo = product.combo;
  const [cp, setCp] = useState<string[]>(() => Array(combo?.pizzas ?? 0).fill(""));
  const [cd, setCd] = useState<string[]>(() => Array(combo?.drinks ?? 0).fill(""));

  const pick: MenuPick = combo
    ? { kind: "combo", productId: product.id, pizzas: cp, drinks: cd, options: opts }
    : { kind: "item", productId: product.id, flavors: product.isPizza ? [product.id, ...flavors.filter(Boolean)] : undefined, crust: crust || null, options: opts, note };
  const line = priceLine(menu, pick);
  const toggle = (g: (typeof groups)[number], id: string) => {
    const inGroup = opts.filter((o) => g.options.some((x) => x.id === o));
    if (opts.includes(id)) return setOpts(opts.filter((o) => o !== id));
    if (inGroup.length >= g.max) return setOpts([...opts.filter((o) => o !== inGroup[0]), id]);
    setOpts([...opts, id]);
  };

  return (
    <div className="no-builder">
      {product.isPizza && !combo && menu.pizzaRules.maxFlavors > 1 && (
        <div className="no-row">
          {Array.from({ length: menu.pizzaRules.maxFlavors - 1 }, (_, i) => (
            <label key={i} className="field">
              <span>{i + 2}º sabor (opcional)</span>
              <select className="input" value={flavors[i] ?? ""} onChange={(e) => { const f = [...flavors]; f[i] = e.target.value; setFlavors(f.slice(0, i + 1).concat(e.target.value ? f.slice(i + 1) : [])); }} disabled={i > 0 && !flavors[i - 1]}>
                <option value="">Inteira</option>
                {pool.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {product.isPizza && !combo && crusts.length > 0 && (
        <label className="field">
          <span>Borda</span>
          <select className="input" value={crust} onChange={(e) => setCrust(e.target.value)}>
            <option value="">Sem borda</option>
            {crusts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.priceCents ? ` (+${money(c.priceCents)})` : ""}</option>)}
          </select>
        </label>
      )}
      {combo && (
        <div className="no-row">
          {cp.map((v, i) => (
            <label key={`p${i}`} className="field">
              <span>Pizza {i + 1}</span>
              <select className="input" value={v} onChange={(e) => setCp(cp.map((x, k) => (k === i ? e.target.value : x)))}>
                <option value="">Escolha</option>
                {combo.flavorOptions.map((o) => <option key={o.id} value={o.id}>{o.name}{o.extraCents ? ` (+${money(o.extraCents)})` : ""}</option>)}
              </select>
            </label>
          ))}
          {cd.map((v, i) => (
            <label key={`d${i}`} className="field">
              <span>Refri {i + 1}</span>
              <select className="input" value={v} onChange={(e) => setCd(cd.map((x, k) => (k === i ? e.target.value : x)))}>
                <option value="">Escolha</option>
                {combo.drinkOptions.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <fieldset key={g.id} className="plain-fieldset no-opts">
          <legend>{g.name}{g.max > 1 ? ` (até ${g.max})` : ""}</legend>
          {g.options.map((o) => (
            <label key={o.id} className="no-opt">
              <input type="checkbox" checked={opts.includes(o.id)} onChange={() => toggle(g, o.id)} />
              {o.name}{o.priceCents ? ` (+${money(o.priceCents)})` : ""}
            </label>
          ))}
        </fieldset>
      ))}
      {!combo && (
        <label className="field">
          <span>Observação</span>
          <input className="input" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: sem cebola" />
        </label>
      )}
      <div className="no-row no-row--end">
        <span className="stepper">
          <button type="button" aria-label="Menos" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <b className="num">{qty}</b>
          <button type="button" aria-label="Mais" onClick={() => setQty(qty + 1)}>+</button>
        </span>
        <button
          type="button"
          className="btn btn--primary"
          disabled={typeof line === "string"}
          onClick={() => typeof line !== "string" && onAdd({ key: JSON.stringify(pick), ...line, qty, pick })}
        >
          <IconPlus size={14} />
          {typeof line === "string" ? (combo ? "Escolha os itens do combo" : line) : `Adicionar ${money(qty * line.unitCents)}`}
        </button>
      </div>
    </div>
  );
}
