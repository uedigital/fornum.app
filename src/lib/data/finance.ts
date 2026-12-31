// Financeiro no banco: notas de compra (XML ou foto), itens com categoria aprendida, insumos com custo da última
// compra, ficha técnica por produto, custos fixos e resultado do mês. Só no servidor.

import { ready } from "@/lib/db";
import { guessContent, type Nfe } from "@/lib/nfe";
import { suggestCategory } from "@/lib/ncm";
import type { Cents, PurchaseInvoice, PurchaseInvoiceItem } from "@/lib/types";
import { cardFeePct, FINANCE_DEFAULT, getFlags, setFlags, type FinanceSettings } from "./flags";
import * as mock from "./mock";

export type BaseUnit = "g" | "ml" | "un";

/** Mesmo produto do mesmo fornecedor (código do fornecedor), ou a descrição quando não há código. */
export function itemKey(cnpj: string, code: string, description: string) {
  return cnpj && code ? `${cnpj}|${code}` : `d|${description.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

export interface DraftItem {
  line: number;
  key: string;
  code: string;
  description: string;
  ncm: string;
  qty: number;
  unit: string;
  unitCents: number;
  totalCents: number;
  categoryId: string;
  categorySource: "aprendida" | "ncm" | "loja";
  contentQty: number;
  baseUnit: BaseUnit;
}

/** Itens da nota lida, já com a categoria e o conteúdo que a loja ensinou antes (ou o sugerido). */
export async function draftFromNfe(storeSlug: string, nfe: Nfe): Promise<DraftItem[]> {
  const keys = nfe.items.map((i) => itemKey(nfe.cnpj, i.code, i.description));
  const learned = await learnedFor(storeSlug, keys);
  return nfe.items.map((i, k) => {
    const key = keys[k];
    const l = learned.get(key);
    const guess = guessContent(i.unit, i.description);
    const sug = l?.categoryId ?? suggestCategory(i.ncm);
    return {
      line: i.line, key, code: i.code, description: i.description, ncm: i.ncm, qty: i.qty, unit: i.unit, unitCents: i.unitCents, totalCents: i.totalCents,
      categoryId: sug ?? "",
      categorySource: l?.categoryId ? "aprendida" : "ncm",
      contentQty: l?.contentQty ?? guess.qty,
      baseUnit: l?.baseUnit ?? guess.base,
    };
  });
}

async function learnedFor(storeSlug: string, keys: string[]) {
  const out = new Map<string, { categoryId: string | null; contentQty: number | null; baseUnit: BaseUnit | null }>();
  const sql = await ready();
  if (!sql || !keys.length) return out;
  const rows = await sql<{ item_key: string; category_id: string | null; content_qty: string | null; base_unit: BaseUnit | null }[]>`
    select item_key, category_id, content_qty, base_unit from finance_items where store_slug = ${storeSlug} and item_key in ${sql(keys)}`;
  for (const r of rows) out.set(r.item_key, { categoryId: r.category_id, contentQty: r.content_qty === null ? null : Number(r.content_qty), baseUnit: r.base_unit });
  return out;
}

async function learn(sql: NonNullable<Awaited<ReturnType<typeof ready>>>, storeSlug: string, it: { key: string; description: string; categoryId?: string; contentQty?: number; baseUnit?: BaseUnit }) {
  await sql`
    insert into finance_items (store_slug, item_key, name, category_id, content_qty, base_unit)
    values (${storeSlug}, ${it.key}, ${it.description}, ${it.categoryId ?? null}, ${it.contentQty ?? null}, ${it.baseUnit ?? null})
    on conflict (store_slug, item_key) do update set
      category_id = coalesce(excluded.category_id, finance_items.category_id),
      content_qty = coalesce(excluded.content_qty, finance_items.content_qty),
      base_unit = coalesce(excluded.base_unit, finance_items.base_unit),
      updated_at = now()`;
}

export class FinanceError extends Error {}

/** Grava a nota do XML. Nota repetida (mesma chave) é recusada. */
export async function saveXmlInvoice(storeSlug: string, nfe: Nfe, items: DraftItem[], email: string | null): Promise<string> {
  const sql = await ready();
  if (!sql) throw new FinanceError("O banco de dados não está ligado.");
  if (nfe.accessKey) {
    const [dup] = await sql`select 1 from purchase_invoices where store_slug = ${storeSlug} and access_key = ${nfe.accessKey}`;
    if (dup) throw new FinanceError(`A nota ${nfe.number} de ${nfe.supplier} já foi lançada.`);
  }
  const issued = nfe.issuedAt ? new Date(nfe.issuedAt) : new Date();
  return sql.begin(async (tx) => {
    const [inv] = await tx<{ id: string }[]>`
      insert into purchase_invoices (store_slug, access_key, number, issued_at, supplier, cnpj, total_cents, source, created_by)
      values (${storeSlug}, ${nfe.accessKey || null}, ${nfe.number}, ${Number.isNaN(issued.getTime()) ? new Date() : issued}, ${nfe.supplier}, ${nfe.cnpj}, ${nfe.totalCents}, 'xml', ${email})
      returning id::text`;
    for (const it of items) {
      await tx`
        insert into purchase_items (invoice_id, line, item_key, code, description, ncm, qty, unit, unit_cents, total_cents, category_id, category_source)
        values (${inv.id}, ${it.line}, ${it.key}, ${it.code}, ${it.description}, ${it.ncm}, ${it.qty}, ${it.unit}, ${it.unitCents}, ${it.totalCents}, ${it.categoryId}, ${it.categorySource})`;
      await learn(tx as never, storeSlug, { key: it.key, description: it.description, categoryId: it.categoryId, contentQty: it.contentQty, baseUnit: it.baseUnit });
    }
    return inv.id;
  });
}

/** Nota sem XML (foto ou digitada): entra inteira numa categoria. */
export async function savePhotoInvoice(storeSlug: string, d: { supplier: string; totalCents: number; categoryId: string; date: string }, email: string | null) {
  const sql = await ready();
  if (!sql) throw new FinanceError("O banco de dados não está ligado.");
  const when = /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? new Date(`${d.date}T12:00:00-03:00`) : new Date();
  await sql`
    insert into purchase_invoices (store_slug, issued_at, supplier, total_cents, source, category_id, created_by)
    values (${storeSlug}, ${when}, ${d.supplier}, ${d.totalCents}, 'foto', ${d.categoryId}, ${email})`;
}

export async function deleteInvoice(storeSlug: string, id: string) {
  const sql = await ready();
  if (!sql) return;
  await sql`delete from purchase_invoices where store_slug = ${storeSlug} and id = ${id}`;
}

/** Troca a categoria de um item (e ensina para as próximas notas) ou de uma nota por foto. */
export async function setCategory(storeSlug: string, target: { itemId?: string; invoiceId?: string }, categoryId: string) {
  const sql = await ready();
  if (!sql) return;
  if (target.itemId) {
    const [it] = await sql<{ item_key: string; description: string }[]>`
      update purchase_items i set category_id = ${categoryId}, category_source = 'loja'
      from purchase_invoices p where i.id = ${target.itemId} and p.id = i.invoice_id and p.store_slug = ${storeSlug}
      returning i.item_key, i.description`;
    if (it) await learn(sql, storeSlug, { key: it.item_key, description: it.description, categoryId });
  } else if (target.invoiceId) {
    await sql`update purchase_invoices set category_id = ${categoryId} where store_slug = ${storeSlug} and id = ${target.invoiceId} and source = 'foto'`;
  }
}

const ddmm = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/** Notas do mês (AAAA-MM), mais recentes primeiro. */
export async function listInvoices(storeSlug: string, month: string): Promise<(Omit<PurchaseInvoice, "items"> & { items: (PurchaseInvoiceItem & { id: string })[] })[]> {
  const sql = await ready();
  if (!sql) return [];
  const invs = await sql<{ id: string; issued_at: Date; supplier: string; cnpj: string | null; total_cents: number; source: "xml" | "foto"; category_id: string | null; number: string | null }[]>`
    select id::text, issued_at, supplier, cnpj, total_cents, source, category_id, number from purchase_invoices
    where store_slug = ${storeSlug} and to_char(issued_at at time zone 'America/Sao_Paulo', 'YYYY-MM') = ${month}
    order by issued_at desc, id desc limit 200`;
  if (!invs.length) return [];
  const items = await sql<{ id: string; invoice_id: string; description: string; ncm: string | null; total_cents: number; category_id: string; category_source: PurchaseInvoiceItem["categorySource"] }[]>`
    select id::text, invoice_id::text, description, ncm, total_cents, category_id, category_source from purchase_items
    where invoice_id in ${sql(invs.map((i) => i.id))} order by line`;
  return invs.map((i) => ({
    id: i.id,
    date: ddmm(i.issued_at),
    supplier: i.number ? `${i.supplier} (NF ${i.number})` : i.supplier,
    supplierCnpj: i.cnpj ?? undefined,
    totalCents: i.total_cents,
    source: i.source,
    categoryId: i.category_id ?? undefined,
    items: items.filter((x) => x.invoice_id === i.id).map((x) => ({ id: x.id, description: x.description, ncm: x.ncm ?? "", totalCents: x.total_cents, categoryId: x.category_id, categorySource: x.category_source })),
  }));
}

// ---------- insumos e ficha técnica ----------

export interface Ingredient {
  key: string;
  name: string;
  supplier: string;
  baseUnit: BaseUnit;
  /** quanto vem em cada unidade comprada, na unidade base */
  contentQty: number;
  /** unidade da nota (KG, CX, UN...) */
  unit: string;
  /** preço da unidade comprada, na última nota */
  lastUnitCents: number;
  /** custo por grama, ml ou unidade */
  costPerBase: number;
  lastDate: string;
  categoryId: string | null;
  /** cadastrado à mão, sem nota */
  manual: boolean;
}

/** Cada produto comprado, com o preço da última nota em que apareceu. */
export async function listIngredients(storeSlug: string): Promise<Ingredient[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ item_key: string; description: string; supplier: string; unit: string; unit_cents: string; issued_at: Date; name: string | null; content_qty: string | null; base_unit: BaseUnit | null; category_id: string | null }[]>`
    select distinct on (i.item_key) i.item_key, i.description, p.supplier, i.unit, i.unit_cents, p.issued_at,
      f.name, f.content_qty, f.base_unit, coalesce(f.category_id, i.category_id) as category_id
    from purchase_items i
    join purchase_invoices p on p.id = i.invoice_id and p.store_slug = ${storeSlug}
    left join finance_items f on f.store_slug = p.store_slug and f.item_key = i.item_key
    order by i.item_key, p.issued_at desc, i.id desc`;
  // insumos cadastrados à mão (sem nota): preço que a loja informou
  const manual = await sql<{ item_key: string; name: string; content_qty: string; base_unit: BaseUnit; manual_price_cents: string; manual_at: Date }[]>`
    select item_key, name, content_qty, base_unit, manual_price_cents, manual_at from finance_items
    where store_slug = ${storeSlug} and manual_price_cents is not null and item_key like 'm|%'`;
  const fromNotes = rows
    .map((r) => {
      const guess = guessContent(r.unit, r.description);
      const contentQty = r.content_qty !== null && Number(r.content_qty) > 0 ? Number(r.content_qty) : guess.qty;
      const lastUnitCents = Number(r.unit_cents);
      return {
        key: r.item_key,
        name: r.name || r.description,
        supplier: r.supplier,
        baseUnit: r.base_unit ?? guess.base,
        contentQty,
        unit: r.unit,
        lastUnitCents,
        costPerBase: lastUnitCents / contentQty,
        lastDate: ddmm(r.issued_at),
        categoryId: r.category_id,
        manual: false,
      };
    });
  const manualItems = manual.map((m) => ({
    key: m.item_key, name: m.name, supplier: "Cadastrado à mão", baseUnit: m.base_unit, contentQty: Number(m.content_qty), unit: "UN",
    lastUnitCents: Number(m.manual_price_cents), costPerBase: Number(m.manual_price_cents) / Number(m.content_qty), lastDate: ddmm(m.manual_at), categoryId: null, manual: true,
  }));
  return [...fromNotes, ...manualItems].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Insumo sem nota: a loja informa quanto pagou por uma embalagem e quanto vem nela. */
export async function saveManualIngredient(storeSlug: string, d: { key?: string; name: string; priceCents: number; contentQty: number; baseUnit: BaseUnit }) {
  const sql = await ready();
  if (!sql) throw new FinanceError("O banco de dados não está ligado.");
  const key = d.key?.startsWith("m|") ? d.key : `m|${crypto.randomUUID()}`;
  await sql`
    insert into finance_items (store_slug, item_key, name, content_qty, base_unit, manual_price_cents, manual_at)
    values (${storeSlug}, ${key}, ${d.name}, ${d.contentQty}, ${d.baseUnit}, ${d.priceCents}, now())
    on conflict (store_slug, item_key) do update set name = excluded.name, content_qty = excluded.content_qty, base_unit = excluded.base_unit,
      manual_price_cents = excluded.manual_price_cents, manual_at = now(), updated_at = now()`;
  return key;
}

/** A loja corrige quanto vem na embalagem (ex.: a caixa tem 12 latas de 350 ml) ou o nome do insumo. */
export async function setIngredient(storeSlug: string, key: string, d: { name: string; contentQty: number; baseUnit: BaseUnit }) {
  const sql = await ready();
  if (!sql) return;
  await sql`
    insert into finance_items (store_slug, item_key, name, content_qty, base_unit) values (${storeSlug}, ${key}, ${d.name}, ${d.contentQty}, ${d.baseUnit})
    on conflict (store_slug, item_key) do update set name = excluded.name, content_qty = excluded.content_qty, base_unit = excluded.base_unit, updated_at = now()`;
}

export interface RecipeLine {
  key: string;
  /** quantidade na unidade base do insumo (g, ml ou un) */
  qty: number;
}

export async function listRecipes(storeSlug: string): Promise<Record<string, RecipeLine[]>> {
  const sql = await ready();
  if (!sql) return {};
  const rows = await sql<{ product_id: string; lines: RecipeLine[] }[]>`select product_id, lines from recipes where store_slug = ${storeSlug}`;
  return Object.fromEntries(rows.map((r) => [r.product_id, r.lines]));
}

export async function saveRecipe(storeSlug: string, productId: string, lines: RecipeLine[], email: string | null) {
  const sql = await ready();
  if (!sql) throw new FinanceError("O banco de dados não está ligado.");
  await sql`
    insert into recipes (store_slug, product_id, lines, updated_by) values (${storeSlug}, ${productId}, ${sql.json(lines as never)}, ${email})
    on conflict (store_slug, product_id) do update set lines = excluded.lines, updated_by = excluded.updated_by, updated_at = now()`;
}

// ---------- custos fixos, volume e resultado ----------

export async function getFinanceSettings(storeSlug: string): Promise<FinanceSettings> {
  const { finance } = await getFlags(storeSlug);
  const s = { ...FINANCE_DEFAULT, ...(finance ?? {}) };
  // custos salvos antes da tabela por faixa: entram a tabela da maquininha e as taxas do Mercado Pago na hora
  if (finance && (finance.feesVersion ?? 1) < 2) {
    Object.assign(s, { cardTiers: FINANCE_DEFAULT.cardTiers, feesVersion: 2, mixPixPct: 0, cardPixPct: 0 });
    if (!finance.mpCreditPct) s.mpCreditPct = FINANCE_DEFAULT.mpCreditPct;
    if (!finance.mpPixPct) s.mpPixPct = FINANCE_DEFAULT.mpPixPct;
  }
  return s;
}

export async function setFinanceSettings(storeSlug: string, s: FinanceSettings) {
  await setFlags(storeSlug, { finance: s });
}

export const fixedTotal = (s: FinanceSettings) => s.rentCents + s.powerCents + s.internetCents + s.proLaboreCents + s.salariesCents + s.otherCents;

/** Pizzas vendidas nos últimos 30 dias, pelos pedidos do Fornum (combo conta as pizzas que leva). */
export async function pizzasLast30(storeSlug: string, pizzaIds: Set<string>, comboPizzas: Map<string, number>): Promise<number> {
  const sql = await ready();
  if (!sql) return 0;
  const rows = await sql<{ items: { qty: number; pick?: { productId?: string } }[] }[]>`
    select items from orders where store_slug = ${storeSlug} and status <> 'cancelado'
      and payment_status in ('aprovado', 'na_entrega') and created_at > now() - interval '30 days'`;
  let n = 0;
  for (const r of rows)
    for (const l of r.items ?? []) {
      const id = l.pick?.productId ?? "";
      if (pizzaIds.has(id)) n += l.qty;
      else if (comboPizzas.has(id)) n += l.qty * comboPizzas.get(id)!;
    }
  return n;
}

export interface MonthTotals {
  month: string;
  label: string;
  salesCents: Cents;
  orders: number;
  /** desconto de fidelização (cashback usado e prêmios da roleta) já fora de salesCents */
  loyaltyCents: Cents;
  /** estimativa: vendas × taxa média de cartão e Pix */
  feesCents: Cents;
  /** quanto das vendas veio do iFood e quanto disso é comissão */
  ifoodSalesCents: Cents;
  ifoodFeesCents: Cents;
  food99SalesCents: Cents;
  food99FeesCents: Cents;
  /** vendas de revenda (bebidas), com imposto menor */
  resaleCents: Cents;
  taxCents: Cents;
  purchasesCents: Cents;
  purchasesByCategory: Record<string, Cents>;
  fixedCostsCents: Cents;
  couriersCents: Cents;
}

const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Resultado do mês a partir do banco: vendas, compras por categoria, motoboys e os custos fixos informados. */
/** Categorias de revenda: as que a loja marcou, ou as de bebida. */
export function resaleCategories(s: FinanceSettings, categories: { id: string; name: string }[]) {
  if (s.resaleCategoryIds) return new Set(s.resaleCategoryIds);
  return new Set(categories.filter((c) => /bebida/i.test(`${c.id} ${c.name}`)).map((c) => c.id));
}

/**
 * Combo com refri: a parte do refri é revenda (imposto menor). O Fornum separa pelo preço médio das bebidas,
 * do mesmo jeito que a nota fiscal precisa discriminar a pizza e o refri do combo.
 */
/** Taxa de cada pedido: Mercado Pago pelo cardápio (crédito ou Pix), maquininha (pela mistura) ou dinheiro (zero). */
export function feeOf(s: FinanceSettings, method: string, status: string, monthSalesCents = 0, origin: string | null = null) {
  // pedido do iFood: só a comissão do plano da loja (o dinheiro não passa pelo Mercado Pago nem pela maquininha)
  if (origin === "ifood") return s.ifoodFeePct ?? 0;
  if (origin === "99food") return s.food99FeePct ?? 0;
  // pelo cardápio: Mercado Pago (crédito à vista na hora ou Pix); boleto não é oferecido
  if (status === "aprovado") return method === "pix" ? s.mpPixPct : s.mpCreditPct;
  if (method === "dinheiro") return 0;
  if (method === "pix") return 0;
  return cardFeePct(s, monthSalesCents);
}

const ifoodPart = (s: FinanceSettings, rows: { total_cents: number; origin: string | null }[]) => {
  const of = (app: string) => rows.filter((o) => o.origin === app).reduce((t, o) => t + o.total_cents, 0);
  const sales = of("ifood");
  const sales99 = of("99food");
  return {
    ifoodSalesCents: sales, ifoodFeesCents: Math.round((sales * (s.ifoodFeePct ?? 0)) / 100),
    food99SalesCents: sales99, food99FeesCents: Math.round((sales99 * (s.food99FeePct ?? 0)) / 100),
  };
};

export async function monthTotals(storeSlug: string, month: string, s: FinanceSettings, resaleIds: Set<string> = new Set(), comboDrinkCents: Map<string, number> = new Map()): Promise<MonthTotals> {
  const sql = await ready();
  const base = { month, label: monthLabel(month), fixedCostsCents: fixedTotal(s) };
  if (!sql) return { ...base, salesCents: 0, orders: 0, loyaltyCents: 0, feesCents: 0, ifoodSalesCents: 0, ifoodFeesCents: 0, food99SalesCents: 0, food99FeesCents: 0, resaleCents: 0, taxCents: 0, purchasesCents: 0, purchasesByCategory: {}, couriersCents: 0 };
  // mês no horário de Brasília (UTC−3, sem horário de verão)
  const [y, mo] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, mo - 1, 1, 3));
  const end = new Date(Date.UTC(y, mo, 1, 3));
  const orderRows = await sql<{ total_cents: number; payment_method: string; payment_status: string; origin: string | null; items: { qty: number; unitCents: number; pick?: { productId?: string } }[]; loyalty_cents: number }[]>`
    select total_cents, payment_method, payment_status, origin, items, cashback_cents + prize_cents as loyalty_cents from orders
    where store_slug = ${storeSlug} and status <> 'cancelado' and payment_status in ('aprovado', 'na_entrega') and created_at >= ${start} and created_at < ${end}`;
  const sales = { total: orderRows.reduce((t, o) => t + o.total_cents, 0), n: orderRows.length };
  // receita de revenda (bebidas): imposto menor no Simples (monofásico e ST)
  const resaleOf = (l: { qty: number; unitCents: number; pick?: { productId?: string } }) => {
    const id = l.pick?.productId ?? "";
    if (resaleIds.has(id)) return l.qty * l.unitCents;
    const drink = comboDrinkCents.get(id);
    return drink ? l.qty * Math.min(l.unitCents, drink) : 0;
  };
  const resaleCents = orderRows.reduce((t, o) => t + (o.items ?? []).reduce((u, l) => u + resaleOf(l), 0), 0);
  const cats = await sql<{ category_id: string; total: string }[]>`
    select category_id, sum(total)::text as total from (
      select i.category_id, i.total_cents as total from purchase_items i join purchase_invoices p on p.id = i.invoice_id
        where p.store_slug = ${storeSlug} and p.source = 'xml' and p.issued_at >= ${start} and p.issued_at < ${end}
      union all
      select p.category_id, p.total_cents from purchase_invoices p
        where p.store_slug = ${storeSlug} and p.source = 'foto' and p.issued_at >= ${start} and p.issued_at < ${end}
    ) x group by category_id`;
  const [couriers] = await sql<{ total: string | null }[]>`
    select sum(amount_cents)::text as total from cash_entries
    where store_slug = ${storeSlug} and kind = 'saida' and canceled_at is null and reason = 'Pagamento de motoboy' and created_at >= ${start} and created_at < ${end}`.catch(() => [{ total: null }]);
  const salesCents = Number(sales?.total ?? 0);
  const purchasesByCategory = Object.fromEntries(cats.map((c) => [c.category_id ?? "outros", Number(c.total)]));
  return {
    ...base,
    salesCents,
    orders: Number(sales?.n ?? 0),
    loyaltyCents: orderRows.reduce((t, o) => t + o.loyalty_cents, 0),
    feesCents: Math.round(orderRows.reduce((t, o) => t + (o.total_cents * feeOf(s, o.payment_method, o.payment_status, sales.total, o.origin)) / 100, 0)),
    ...ifoodPart(s, orderRows),
    resaleCents,
    taxCents: Math.round(((salesCents - resaleCents) * s.taxPct + resaleCents * s.resaleTaxPct) / 100),
    purchasesCents: Object.values(purchasesByCategory).reduce((a, b) => a + b, 0),
    purchasesByCategory,
    couriersCents: Number(couriers?.total ?? 0),
  };
}

export const expenseCategories = () => mock.expenseCategories;
