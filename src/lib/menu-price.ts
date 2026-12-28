// Preço de um item montado no cardápio. Roda no navegador (para mostrar) e no
// servidor (para conferir): o cliente não decide o preço, o servidor refaz a conta
// com o cardápio salvo no banco.

import { activeCrusts, flavorLabel, pizzaPrice, FLAVOR_WORD } from "./pizza";
import type { ComplementGroup, PizzaRules, Product } from "./types";

export interface MenuDoc {
  categories: import("./types").Category[];
  products: Product[];
  complements: ComplementGroup[];
  pizzaRules: PizzaRules;
}

/** O que o cliente escolheu, sem preço. */
export type MenuPick =
  | { kind: "item"; productId: string; flavors?: string[]; crust?: string | null; options?: string[]; note?: string }
  | { kind: "combo"; productId: string; pizzas: string[]; drinks: string[]; options?: string[] };

export interface PricedLine {
  name: string;
  detail?: string;
  unitCents: number;
}

const price = (p: Product) => p.promoPriceCents ?? p.priceCents;

function options(menu: Omit<MenuDoc, "categories">, product: Product, ids: string[]) {
  const groups = menu.complements.filter((g) => product.complementGroupIds.includes(g.id));
  let cents = 0;
  const names: string[] = [];
  for (const g of groups) {
    const picked = g.options.filter((o) => ids.includes(o.id));
    if (picked.length > g.max) return null;
    for (const o of picked) {
      cents += o.priceCents;
      names.push(o.name);
    }
  }
  // opção que não pertence a nenhum grupo do produto
  if (names.length !== new Set(ids).size) return null;
  return { cents, names };
}

/** Monta o item com nome, detalhe e preço. Devolve uma mensagem quando a escolha não vale. */
export function priceLine(menu: Omit<MenuDoc, "categories">, pick: MenuPick): PricedLine | string {
  const product = menu.products.find((p) => p.id === pick.productId);
  if (!product) return "Um item da sacola saiu do cardápio.";
  if (!product.available) return `${product.name} está em falta agora.`;
  const opts = options(menu, product, (pick.options ?? []).slice(0, 30));
  if (!opts) return `Os adicionais de ${product.name} mudaram.`;

  if (pick.kind === "combo") {
    const combo = product.combo;
    if (!combo) return `${product.name} não é mais um combo.`;
    if (pick.pizzas.length !== combo.pizzas || pick.drinks.length !== combo.drinks) return `Monte o ${product.name} de novo.`;
    const flavors = pick.pizzas.map((id) => combo.flavorOptions.find((o) => o.id === id));
    if (flavors.some((f) => !f)) return `Um sabor do ${product.name} mudou.`;
    if (pick.drinks.some((d) => !combo.drinkOptions.includes(d))) return `Um refri do ${product.name} mudou.`;
    const detail = [
      ...(combo.fixed ?? []),
      ...flavors.map((f, i) => `pizza ${i + 1}: ${f!.name}`),
      ...pick.drinks.map((d) => `refri: ${d}`),
      ...opts.names,
    ].join("; ");
    return { name: product.name, detail: detail || undefined, unitCents: price(product) + flavors.reduce((t, f) => t + f!.extraCents, 0) + opts.cents };
  }

  const note = (pick.note ?? "").trim().slice(0, 120);
  let base = price(product);
  let name = product.name;
  const parts: string[] = [];
  if (product.isPizza) {
    const ids = pick.flavors?.length ? pick.flavors : [product.id];
    if (ids[0] !== product.id || ids.length > menu.pizzaRules.maxFlavors || new Set(ids).size !== ids.length) return `Monte a ${product.name} de novo.`;
    const chosen = ids.map((id) => menu.products.find((p) => p.id === id));
    if (chosen.some((p, i) => !p || !p.isPizza || p.combo || (i > 0 && p.categoryId === "doces"))) return `Um sabor da ${product.name} saiu do cardápio.`;
    const off = chosen.find((p) => !p!.available);
    if (off) return `${off!.name} está em falta agora.`;
    const list = chosen as Product[];
    base = pizzaPrice(list, menu.pizzaRules.pricing);
    if (list.length > 1) {
      name = `Pizza ${FLAVOR_WORD[list.length]}`;
      parts.push(flavorLabel(list));
    }
    if (pick.crust) {
      const crust = activeCrusts(menu.pizzaRules).find((c) => c.id === pick.crust);
      if (!crust) return "A borda escolhida não está mais disponível.";
      base += crust.priceCents;
      parts.push(`borda de ${crust.name.toLowerCase()}`);
    }
  } else if ((pick.flavors?.length ?? 0) > 1 || pick.crust) {
    return `Monte ${product.name} de novo.`;
  }
  parts.push(...opts.names);
  if (note) parts.push(`obs: ${note}`);
  return { name, detail: parts.join("; ") || undefined, unitCents: base + opts.cents };
}
