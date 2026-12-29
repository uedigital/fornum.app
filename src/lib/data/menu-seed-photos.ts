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
  "combo-individual": "combo-individual", "combo-super-individual": "combo-super-individual",
  "t20-palmito": "baconzitos", "g-palmito": "baconzitos", "combo-duo-classico": "combo-duo-classico", "combo-duo-gourmet": "combo-duo-gourmet", "combo-gaucho": "combo-gaucho",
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

/**
 * Ajustes pedidos pelo dono, feitos uma vez no cardápio salvo (ver addOnce em menu.ts).
 * Se ele mudar de novo pelo painel, vale o que ele fizer.
 */
export const SEED_FIXES: { store: string; key: string; run: (doc: { products: Product[] }) => void }[] = [
  {
    // o dono já tinha criado as Pepsi pelo painel: tira as duplicadas e põe as fotos nas dele
    store: "hugos-pizza",
    key: "pepsi-fotos-2026-12",
    run: (doc) => {
      doc.products = doc.products.filter((p) => p.id !== "b-pepsi" && p.id !== "b-pepsiblack");
      for (const p of doc.products) {
        if (/^pepsi\s*original/i.test(p.name) && !p.imageUrl) p.imageUrl = "/fotos/hugos-pizza/pepsi.webp";
        if (/^pepsi\s*(zero|black)/i.test(p.name)) {
          if (!p.imageUrl) p.imageUrl = "/fotos/hugos-pizza/pepsi-zero.webp";
          p.name = "Pepsi Black 1 Litro";
        }
      }
    },
  },
  {
    store: "hugos-pizza",
    key: "guarana-fotos-2026-12",
    run: (doc) => {
      for (const p of doc.products) {
        if (p.imageUrl) continue;
        if (/^guaran[aá]\s*zero/i.test(p.name)) p.imageUrl = "/fotos/hugos-pizza/guarana-zero.webp";
        else if (/^guaran[aá]\s*original/i.test(p.name)) p.imageUrl = "/fotos/hugos-pizza/guarana.webp";
      }
    },
  },
  {
    // o painel aberto antes do ajuste gravou por cima: volta só as fotos das Pepsi, sem mexer no nome
    store: "hugos-pizza",
    key: "pepsi-fotos-2-2026-12",
    run: (doc) => {
      for (const p of doc.products) {
        if (p.imageUrl) continue;
        if (/^pepsi\s*(zero|black)/i.test(p.name)) p.imageUrl = "/fotos/hugos-pizza/pepsi-zero.webp";
        else if (/^pepsi\s*original/i.test(p.name)) p.imageUrl = "/fotos/hugos-pizza/pepsi.webp";
      }
    },
  },
];
