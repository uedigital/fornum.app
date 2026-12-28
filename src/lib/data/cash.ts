// Caixa do dia: vendas que entraram pelos pedidos e os lançamentos manuais
// de entrada e saída. Só no servidor. O dia é o de Brasília.

import { ready } from "@/lib/db";

import type { CashKind, CashMethod } from "./cash-labels";
export { REASONS, METHOD_LABEL, type CashKind, type CashMethod } from "./cash-labels";

export interface CashEntry {
  id: string;
  kind: CashKind;
  reason: string;
  description: string;
  method: CashMethod;
  amountCents: number;
  createdBy: string | null;
  createdAt: string;
}

export interface DaySales {
  /** recebido: online aprovado, ou na entrega com o pedido finalizado */
  byMethod: { method: "pix" | "credito" | "maquininha" | "dinheiro"; count: number; cents: number }[];
  /** pago na entrega, ainda na rua ou na cozinha */
  pendingCount: number;
  pendingCents: number;
}

const TZ = "America/Sao_Paulo";
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
export const validDay = (d: string | undefined) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : today());

const g = globalThis as typeof globalThis & { __fornumCash?: (CashEntry & { storeSlug: string })[] };
const memory = (g.__fornumCash ??= []);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });

export async function listCash(storeSlug: string, day: string): Promise<CashEntry[]> {
  const sql = await ready();
  if (!sql) return memory.filter((e) => e.storeSlug === storeSlug && dayOf(e.createdAt) === day).map(({ storeSlug: _s, ...e }) => e);
  const rows = await sql<{ id: string; kind: CashKind; reason: string; description: string; method: CashMethod; amount_cents: number; created_by: string | null; created_at: Date }[]>`
    select id::text, kind, reason, description, method, amount_cents, created_by, created_at from cash_entries
    where store_slug = ${storeSlug} and (created_at at time zone ${TZ})::date = ${day}::date
    order by created_at`;
  return rows.map((r) => ({ id: r.id, kind: r.kind, reason: r.reason, description: r.description, method: r.method, amountCents: r.amount_cents, createdBy: r.created_by, createdAt: r.created_at.toISOString() }));
}

export async function addCash(storeSlug: string, e: Omit<CashEntry, "id" | "createdAt">) {
  const sql = await ready();
  if (!sql) {
    memory.push({ ...e, storeSlug, id: String(Date.now()), createdAt: new Date().toISOString() });
    return;
  }
  await sql`insert into cash_entries (store_slug, kind, reason, description, method, amount_cents, created_by)
    values (${storeSlug}, ${e.kind}, ${e.reason}, ${e.description}, ${e.method}, ${e.amountCents}, ${e.createdBy})`;
}

export async function removeCash(storeSlug: string, id: string) {
  const sql = await ready();
  if (!sql) {
    const i = memory.findIndex((e) => e.storeSlug === storeSlug && e.id === id);
    if (i >= 0) memory.splice(i, 1);
    return;
  }
  if (!/^\d+$/.test(id)) return;
  await sql`delete from cash_entries where store_slug = ${storeSlug} and id = ${id}::bigint`;
}

export async function salesOfDay(storeSlug: string, day: string): Promise<DaySales> {
  const sql = await ready();
  if (!sql) return { byMethod: [], pendingCount: 0, pendingCents: 0 };
  const rows = await sql<{ method: DaySales["byMethod"][number]["method"]; paid: boolean; count: number; cents: number }[]>`
    select payment_method as method,
      (payment_status = 'aprovado' or status = 'finalizado') as paid,
      count(*)::int as count, coalesce(sum(total_cents), 0)::int as cents
    from orders
    where store_slug = ${storeSlug} and status <> 'cancelado'
      and payment_status in ('aprovado', 'na_entrega')
      and (created_at at time zone ${TZ})::date = ${day}::date
    group by 1, 2`;
  const paid = rows.filter((r) => r.paid);
  const pending = rows.filter((r) => !r.paid);
  return {
    byMethod: paid.map(({ method, count, cents }) => ({ method, count, cents })),
    pendingCount: pending.reduce((t, r) => t + r.count, 0),
    pendingCents: pending.reduce((t, r) => t + r.cents, 0),
  };
}
