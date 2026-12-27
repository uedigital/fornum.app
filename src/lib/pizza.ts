import type { Crust, PizzaRules, Product } from "./types";

const price = (p: Product) => p.promoPriceCents ?? p.priceCents;

/** Preço da pizza montada com 1 a N sabores, pela regra da loja. */
export function pizzaPrice(flavors: Product[], pricing: PizzaRules["pricing"]): number {
  if (flavors.length === 0) return 0;
  if (pricing === "media") return Math.round(flavors.reduce((t, f) => t + price(f), 0) / flavors.length);
  return Math.max(...flavors.map(price));
}

/** "1/2 Marguerita, 1/2 Calabresa" ou só "Marguerita" */
export function flavorLabel(flavors: Product[]): string {
  if (flavors.length <= 1) return flavors[0]?.name ?? "";
  return flavors.map((f) => `1/${flavors.length} ${f.name}`).join(", ");
}

export function activeCrusts(rules: PizzaRules): Crust[] {
  return rules.crusts.filter((c) => c.active);
}

export const FLAVOR_WORD = ["", "inteira", "meia a meia", "3 sabores", "4 sabores"];
