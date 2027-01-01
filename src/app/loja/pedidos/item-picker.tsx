"use client";

import { useEffect, useRef, useState } from "react";
import { IconSearch } from "@/components/icons";
import { Kbd, typing } from "@/components/kbd";
import { ProductSheet } from "@/components/product-sheet";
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

const toLine = (line: PricedLine, qty: number, pick: MenuPick): Line => ({ key: JSON.stringify(pick), ...line, qty, pick });

/** Sabores, borda, combo ou adicionais. Sem nada disso (uma Coca), entra direto no clique. */
const hasOptions = (menu: MenuDoc, p: Product) =>
  !!p.combo ||
  (p.isPizza && (menu.pizzaRules.maxFlavors > 1 || activeCrusts(menu.pizzaRules).length > 0)) ||
  menu.complements.some((g) => p.complementGroupIds.includes(g.id) && g.options.length > 0);

/** Ao fechar o popup, o teclado volta para a busca. No toque não: abriria o teclado sozinho. */
const backToSearch = () =>
  requestAnimationFrame(() => {
    if (window.matchMedia("(pointer: fine)").matches) document.getElementById("picker-q")?.focus({ preventScroll: true });
  });

/** O popup do produto no painel; com `initial`, edita um item já adicionado. */
export function ItemPopup({ menu, product, initial, onDone, onClose }: { menu: MenuDoc; product: Product; initial?: Line; onDone: (l: Line) => void; onClose: () => void }) {
  return (
    <ProductSheet
      panel
      product={product}
      doc={menu}
      initial={initial}
      onSubmit={(line, qty, pick) => onDone(toLine(line, qty, pick))}
      onClose={() => {
        onClose();
        backToSearch();
      }}
    />
  );
}

/** Lista do cardápio com busca; o produto abre o mesmo popup do cardápio do cliente. */
export function ItemPicker({ menu, onAdd }: { menu: MenuDoc; onAdd: (l: Line) => void }) {
  const available = menu.products.filter((p) => p.available);
  const cats = [...menu.categories].sort((a, b) => a.position - b.position).filter((c) => available.some((p) => p.categoryId === c.id));
  const [cat, setCat] = useState(cats[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Product | null>(null);
  // item que entrou direto: pisca na lista
  const [flash, setFlash] = useState<{ id: string; name: string; n: number } | null>(null);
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

  const choose = (p: Product) => {
    if (hasOptions(menu, p)) return setOpen(p);
    const pick: MenuPick = { kind: "item", productId: p.id, flavors: p.isPizza ? [p.id] : undefined, crust: null, options: [], note: "" };
    const line = priceLine(menu, pick);
    if (typeof line === "string") return setOpen(p);
    onAdd(toLine(line, 1, pick));
    setFlash((f) => ({ id: p.id, name: p.name, n: (f?.n ?? 0) + 1 }));
  };

  return (
    <section className="no-picker" aria-label="Itens do cardápio">
      <div className="picker-search">
        <IconSearch size={16} />
        {/* na mesa o seletor fica dentro do formulário da rodada: Enter na busca não pode enviar */}
        <input ref={search} id="picker-q" className="input" type="search" aria-keyshortcuts="/" title="Atalho: /" placeholder="Buscar pelo nome do produto" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && e.preventDefault()} />
        {!q && <Kbd>/</Kbd>}
      </div>
      {!term && (
        <div className="picker-cats" role="group" aria-label="Categorias">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.short}</button>
          ))}
        </div>
      )}
      <ul className="no-products">
        {shown.map((p) => {
          const hit = flash?.id === p.id;
          return (
            <li key={p.id}>
              <button type="button" className={`no-product${hit ? ` is-added is-added--${flash.n % 2}` : ""}`} aria-haspopup={hasOptions(menu, p) ? "dialog" : undefined} onClick={() => choose(p)}>
                <span>{p.name}</span>
                {hit && <small className="no-added" aria-hidden="true">Adicionado</small>}
                <span className="num">{money(p.promoPriceCents ?? p.priceCents)}</span>
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="muted">Nada encontrado.</li>}
      </ul>
      <p className="sr-only" role="status">{flash ? `${flash.name} adicionado (${flash.n})` : ""}</p>
      {open && <ItemPopup key={open.id} menu={menu} product={open} onDone={onAdd} onClose={() => setOpen(null)} />}
    </section>
  );
}
