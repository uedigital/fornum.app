import type { Product } from "@/lib/types";

// Fotos iniciais do cardápio da Hugo's Pizza (enviadas pelo dono, guardadas em public/fotos).
// Entram só em produto que nunca teve foto: quem remover ou trocar no painel, manda.

const HUGOS: Record<string, string> = {
  "q-bgg": "bgg", "g-bgg": "bgg",
  "c-baconzitos": "baconzitos", "q-baconzito": "baconzitos",
  "q-frango": "frango", "c-frango": "frango",
  "pop-calabresa": "calabresa-turca",
  "t20-milanese": "frango-milanese", "g-milanese": "frango-milanese",
  "t20-marinara": "marinara", "c-marinara": "marinara", "v-marinara": "marinara",
  "t20-diavola": "diavola", "q-diavola": "diavola", "g-diavola": "diavola",
  "t20-costela": "costela", "pop-costela": "costela", "g-costela": "costela",
  "pop-alho": "alho-e-oleo",
  "t20-atum": "tonno-cipolle", "pop-atum": "tonno-cipolle", "g-tonno": "tonno-cipolle",
  "c-catupiresa": "catupiresa",
  "q-marguerita": "marguerita", "c-margherita": "marguerita",
  "c-capricciosa": "capricciosa",
  "t20-matriciana": "matriciana", "g-matriciana": "matriciana",
  "v-funghi": "tomate-seco-funghi",
  "g-hugo": "pizza-do-hugo",
  "g-baconmel": "bacon-provolone-mel",
  "c-cornbacon": "corn-bacon",
  "pop-mussarela": "mussarela",
  "c-alema": "alema",
  "c-frangocatupiry": "frango-catupiry",
  "c-boscaiola": "boscaiola",
  "g-4queijos": "quatro-queijos", "g-4siciliano": "quatro-queijos",
  "c-portuguesa": "portuguesa",
  "c-milho": "milho", "pop-milho": "milho",
  "g-sweetchilli": "sweet-chilli",
  "v-rucula": "tomate-seco-rucula",
  "g-hermosa": "hermosa",
  "q-calabrias": "das-calabrias", "c-calabrias": "das-calabrias",
  "pop-frangoalho": "frango", "t20-tomateseco": "frango",
  "combo-duo-classico": "combo-duo-classico", "combo-duo-gourmet": "combo-duo-gourmet", "combo-gaucho": "combo-gaucho",
  "b-pepsi": "pepsi", "b-pepsiblack": "pepsi-zero",
  "d-chocolate": "chocolate", "d-branco": "chocolate-branco", "d-brigadeiro": "brigadeiro",
};

// produtos que o dono mandou tirar do cardápio
const REMOVED = new Set(["v-abobrinha", "v-berinjela"]);

export function seedPhotos<T extends { products: { id: string; imageUrl?: string | null }[] }>(storeSlug: string, doc: T): T {
  if (storeSlug !== "hugos-pizza") return doc;
  doc.products = doc.products.filter((p) => !REMOVED.has(p.id));
  for (const p of doc.products) {
    if (p.imageUrl === undefined && HUGOS[p.id]) p.imageUrl = `/fotos/hugos-pizza/${HUGOS[p.id]}.webp`;
  }
  return doc;
}

const drink = (id: string, name: string, description: string, priceCents: number): Product => ({
  id, categoryId: "bebidas", name, description, priceCents, promoPriceCents: null, available: true, isPizza: false, complementGroupIds: [],
});

/** Produtos que o dono pediu para incluir (entram uma vez, ver addOnce). */
export const SEED_PRODUCTS: { store: string; key: string; product: Product }[] = [
  { store: "hugos-pizza", key: "pepsi-1l-2026-12", product: drink("b-pepsi", "Pepsi 1 L", "Garrafa pet 1 litro", 1499) },
  { store: "hugos-pizza", key: "pepsi-black-1l-2026-12", product: drink("b-pepsiblack", "Pepsi Black 1 L", "Garrafa pet 1 litro, sem açúcar", 1499) },
];
