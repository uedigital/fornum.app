// Cardápio de cada loja, guardado no banco como um documento só. Só no servidor.
// Sem banco (local sem POSTGRES_URL), fica na memória; sem nada salvo ainda, vale o cardápio inicial.

import { seedPhotos, SEED_FIXES } from "./menu-seed-photos";
import { getFlags, setFlags } from "./flags";
import { ready } from "@/lib/db";
import type { MenuDoc } from "@/lib/menu-price";
import * as mock from "./mock";
import { ensureLinks, validCode } from "@/lib/short-link";

const g = globalThis as typeof globalThis & { __fornumMenus?: Map<string, MenuDoc> };
const memory = (g.__fornumMenus ??= new Map<string, MenuDoc>());

const initial = (): MenuDoc =>
  structuredClone({ categories: mock.categories, products: mock.products, complements: mock.complements, pizzaRules: mock.pizzaRules });

export async function loadMenu(storeSlug: string): Promise<MenuDoc> {
  const sql = await ready();
  if (!sql) return seedPhotos(storeSlug, structuredClone(memory.get(storeSlug) ?? initial()));
  const [row] = await sql<{ data: MenuDoc }[]>`select data from menus where store_slug = ${storeSlug}`;
  const doc = row ? row.data : initial();
  if (row) await addOnce(storeSlug, doc);
  // produtos sem link curto (cardápio salvo antes do recurso): cria e grava uma vez
  if (row && ensureLinks(doc.products)) await saveMenu(storeSlug, doc, "fornum");
  return seedPhotos(storeSlug, doc);
}

const memVersion = new Map<string, number>();

/** Versão do cardápio salvo (muda a cada gravação): o painel manda de volta para não gravar por cima de outra tela. */
export async function menuVersion(storeSlug: string): Promise<string> {
  const sql = await ready();
  if (!sql) return String(memVersion.get(storeSlug) ?? 0);
  const [row] = await sql<{ v: string }[]>`select (extract(epoch from updated_at) * 1000000)::bigint::text as v from menus where store_slug = ${storeSlug}`;
  return row?.v ?? "0";
}

/** Grava o cardápio e devolve a versão nova. */
export async function saveMenu(storeSlug: string, doc: MenuDoc, email: string | null): Promise<string> {
  ensureLinks(doc.products);
  const sql = await ready();
  if (!sql) {
    memory.set(storeSlug, structuredClone(doc));
    const v = (memVersion.get(storeSlug) ?? 0) + 1;
    memVersion.set(storeSlug, v);
    return String(v);
  }
  const [row] = await sql<{ v: string }[]>`
    insert into menus (store_slug, data, updated_by) values (${storeSlug}, ${sql.json(doc as never)}, ${email})
    on conflict (store_slug) do update set data = excluded.data, updated_by = excluded.updated_by, updated_at = clock_timestamp()
    returning (extract(epoch from updated_at) * 1000000)::bigint::text as v`;
  return row.v;
}

// ---------- conferência do que a tela manda ----------

const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const cents = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000_000;
const id = (v: unknown) => typeof v === "string" && /^[a-z0-9_-]{1,60}$/i.test(v);

/** Confere a estrutura inteira. Devolve a mensagem do primeiro problema ou null. */
export function invalidMenu(raw: unknown): string | null {
  const d = raw as Partial<MenuDoc> | null;
  if (!d || !Array.isArray(d.categories) || !Array.isArray(d.products) || !Array.isArray(d.complements) || !d.pizzaRules) return "Cardápio incompleto.";
  if (d.products.length > 500 || d.categories.length > 50) return "Cardápio grande demais.";
  const hm = (v: unknown) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  for (const c of d.categories) {
    if (!id(c?.id) || !str(c.name, 60) || !c.name.trim() || !str(c.short, 30) || !Number.isInteger(c.position)) return "Categoria inválida: toda categoria precisa de nome.";
    if (c.visible !== undefined && typeof c.visible !== "boolean") return `Visibilidade inválida em ${c.name}.`;
    const w = c.window;
    if (w != null && (!Array.isArray(w.days) || !w.days.length || w.days.some((x) => !Number.isInteger(x) || x < 0 || x > 6) || !hm(w.from) || !hm(w.to) || w.from === w.to))
      return `Período inválido em ${c.name}: escolha os dias e um horário de início e fim.`;
  }
  if (new Set(d.categories.map((c) => c.id)).size !== d.categories.length) return "Categoria repetida.";
  const cats = new Set(d.categories.map((c) => c.id));
  const groups = new Set(d.complements.map((x) => x?.id));
  const seen = new Set<string>();
  for (const p of d.products) {
    if (!p || !id(p.id) || seen.has(p.id)) return "Produto com identificação repetida ou inválida.";
    seen.add(p.id);
    if (!str(p.name, 80) || !p.name.trim()) return "Todo produto precisa de nome.";
    if (!str(p.description, 400)) return `Descrição grande demais em ${p.name}.`;
    if (!cats.has(p.categoryId)) return `${p.name} está numa categoria que não existe.`;
    if (!cents(p.priceCents) || (p.promoPriceCents !== null && !cents(p.promoPriceCents))) return `Preço inválido em ${p.name}.`;
    if (typeof p.available !== "boolean" || typeof p.isPizza !== "boolean") return `Dados inválidos em ${p.name}.`;
    if (!Array.isArray(p.complementGroupIds) || p.complementGroupIds.some((x) => !groups.has(x))) return `Adicionais inválidos em ${p.name}.`;
    if (p.imageUrl != null && (typeof p.imageUrl !== "string" || !/^(\/api\/foto\/[a-z0-9-]{8,64}|\/fotos\/[a-z0-9-]{2,40}\/[a-z0-9-]{2,60}\.webp)$/.test(p.imageUrl))) return `Foto inválida em ${p.name}.`;
    if (p.link !== undefined && !validCode(p.link)) return `Link curto inválido em ${p.name}.`;
    if (p.combo) {
      const c = p.combo;
      if (!Number.isInteger(c.pizzas) || c.pizzas < 0 || c.pizzas > 6 || !Number.isInteger(c.drinks) || c.drinks < 0 || c.drinks > 6) return `Regras do combo ${p.name} inválidas.`;
      if (!Array.isArray(c.flavorOptions) || c.flavorOptions.some((o) => !id(o?.id) || !str(o.name, 80) || !cents(o.extraCents))) return `Sabores do combo ${p.name} inválidos.`;
      if (!Array.isArray(c.drinkOptions) || c.drinkOptions.some((x) => !str(x, 80))) return `Refris do combo ${p.name} inválidos.`;
    }
  }
  for (const gr of d.complements) {
    if (!id(gr?.id) || !str(gr.name, 60) || !Number.isInteger(gr.max) || !Array.isArray(gr.options)) return "Grupo de adicionais inválido.";
    if (gr.options.some((o) => !id(o?.id) || !str(o.name, 100) || !cents(o.priceCents))) return `Opção inválida em ${gr.name}.`;
  }
  const r = d.pizzaRules;
  if (![1, 2, 3, 4].includes(r.maxFlavors) || !["mais_cara", "media"].includes(r.pricing) || !Array.isArray(r.crusts)) return "Regras da pizza inválidas.";
  if (r.crusts.some((c) => !id(c?.id) || !str(c.name, 60) || !c.name.trim() || !cents(c.priceCents) || typeof c.active !== "boolean")) return "Borda inválida.";
  return null;
}

/** Gerente só esgota ou volta itens: do que ele mandou, vale apenas o "disponível". */
export function onlyAvailability(current: MenuDoc, sent: MenuDoc): MenuDoc {
  const on = new Map(sent.products.map((p) => [p.id, p.available]));
  return { ...current, products: current.products.map((p) => (on.has(p.id) ? { ...p, available: !!on.get(p.id) } : p)) };
}

/** Ajustes pedidos pelo dono: rodam uma vez no cardápio salvo e ficam gravados. */
async function addOnce(storeSlug: string, doc: MenuDoc) {
  const flags = await getFlags(storeSlug);
  const done = new Set(flags.seeds ?? []);
  const pending = SEED_FIXES.filter((s) => s.store === storeSlug && !done.has(s.key));
  if (!pending.length) return;
  for (const s of pending) s.run(doc);
  await saveMenu(storeSlug, doc, "fornum");
  await setFlags(storeSlug, { seeds: [...done, ...pending.map((s) => s.key)] });
}
