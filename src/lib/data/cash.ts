// Caixa por turno: abre com o troco contado, recebe as vendas dos pedidos e os
// lançamentos de entrada e saída, e fecha com a contagem da gaveta (sobra ou falta).
// Turno, e não dia, porque a pizzaria fecha depois da meia-noite. Só no servidor.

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
  createdBy: string;
  createdAt: string;
  /** lançamento errado não some: fica cancelado, com quem cancelou e quando */
  canceledBy: string | null;
  canceledAt: string | null;
}

export interface CashSession {
  id: string;
  openedAt: string;
  openedBy: string | null;
  openingCents: number;
  closedAt: string | null;
  closedBy: string | null;
  /** gravados no fechamento */
  expectedCents: number | null;
  countedCents: number | null;
  note: string;
}

export interface Sales {
  /** recebido: online aprovado, ou na entrega com o pedido finalizado */
  byMethod: { method: "pix" | "credito" | "maquininha" | "dinheiro" | "ifood" | "99food"; count: number; cents: number }[];
  /** pago na entrega, ainda na rua ou na cozinha */
  pendingCount: number;
  pendingCents: number;
}

export interface SessionView {
  session: CashSession;
  entries: CashEntry[];
  sales: Sales;
  salesCents: number;
  inCents: number;
  outCents: number;
  /** o que deveria estar na gaveta agora (ou no fechamento) */
  drawerCents: number;
  /** dinheiro de entregas ainda com os motoboys (sem acerto): não está na gaveta */
  withCouriersCents: number;
}

type Row = {
  id: string; opened_at: Date; opened_by: string | null; opening_cents: number; closed_at: Date | null; closed_by: string | null;
  expected_cents: number | null; counted_cents: number | null; note: string;
};
const toSession = (r: Row): CashSession => ({
  id: String(r.id), openedAt: r.opened_at.toISOString(), openedBy: r.opened_by, openingCents: r.opening_cents,
  closedAt: r.closed_at?.toISOString() ?? null, closedBy: r.closed_by, expectedCents: r.expected_cents, countedCents: r.counted_cents, note: r.note,
});
const COLS = "id::text as id, opened_at, opened_by, opening_cents, closed_at, closed_by, expected_cents, counted_cents, note";

// sem banco (local), tudo na memória
type Mem = { sessions: (CashSession & { storeSlug: string })[]; entries: (CashEntry & { storeSlug: string; sessionId: string })[] };
const g = globalThis as typeof globalThis & { __fornumCash2?: Mem };
const mem = (g.__fornumCash2 ??= { sessions: [], entries: [] });

/** Erro que a tela mostra como está. */
export class CashError extends Error {}

export async function openSession(storeSlug: string, openingCents: number, by: string): Promise<CashSession> {
  const sql = await ready();
  if (!sql) {
    if (mem.sessions.some((s) => s.storeSlug === storeSlug && !s.closedAt)) throw new CashError("O caixa já está aberto.");
    const s = { storeSlug, id: String(Date.now()), openedAt: new Date().toISOString(), openedBy: by, openingCents, closedAt: null, closedBy: null, expectedCents: null, countedCents: null, note: "" };
    mem.sessions.unshift(s);
    return s;
  }
  try {
    const [r] = await sql.unsafe<Row[]>(`insert into cash_sessions (store_slug, opened_by, opening_cents) values ($1, $2, $3) returning ${COLS}`, [storeSlug, by, openingCents]);
    return toSession(r);
  } catch {
    // o índice único só deixa um caixa aberto por loja
    throw new CashError("O caixa já está aberto.");
  }
}

export async function currentSession(storeSlug: string): Promise<CashSession | null> {
  const sql = await ready();
  if (!sql) return mem.sessions.find((s) => s.storeSlug === storeSlug && !s.closedAt) ?? null;
  const [r] = await sql.unsafe<Row[]>(`select ${COLS} from cash_sessions where store_slug = $1 and closed_at is null limit 1`, [storeSlug]);
  return r ? toSession(r) : null;
}

export async function getSession(storeSlug: string, id: string): Promise<CashSession | null> {
  const sql = await ready();
  if (!sql) return mem.sessions.find((s) => s.storeSlug === storeSlug && s.id === id) ?? null;
  if (!/^\d{1,18}$/.test(id)) return null;
  const [r] = await sql.unsafe<Row[]>(`select ${COLS} from cash_sessions where store_slug = $1 and id = $2::bigint`, [storeSlug, id]);
  return r ? toSession(r) : null;
}

export async function listSessions(storeSlug: string, limit = 30): Promise<CashSession[]> {
  const sql = await ready();
  if (!sql) return mem.sessions.filter((s) => s.storeSlug === storeSlug).slice(0, limit);
  const rows = await sql.unsafe<Row[]>(`select ${COLS} from cash_sessions where store_slug = $1 order by opened_at desc limit $2`, [storeSlug, limit]);
  return rows.map(toSession);
}

async function entriesOf(storeSlug: string, sessionId: string): Promise<CashEntry[]> {
  const sql = await ready();
  if (!sql) return mem.entries.filter((e) => e.storeSlug === storeSlug && e.sessionId === sessionId).map(({ storeSlug: _a, sessionId: _b, ...e }) => e);
  const rows = await sql<{ id: string; kind: CashKind; reason: string; description: string; method: CashMethod; amount_cents: number; created_by: string | null; created_at: Date; canceled_by: string | null; canceled_at: Date | null }[]>`
    select id::text as id, kind, reason, description, method, amount_cents, created_by, created_at, canceled_by, canceled_at from cash_entries
    where store_slug = ${storeSlug} and session_id = ${sessionId}::bigint order by created_at`;
  return rows.map((r) => ({
    id: r.id, kind: r.kind, reason: r.reason, description: r.description, method: r.method, amountCents: r.amount_cents,
    createdBy: r.created_by ?? "sem registro", createdAt: r.created_at.toISOString(), canceledBy: r.canceled_by, canceledAt: r.canceled_at?.toISOString() ?? null,
  }));
}

/** Vendas feitas dentro do turno (do horário de abertura até o fechamento, ou agora). */
async function withCouriers(storeSlug: string, s: CashSession): Promise<number> {
  const sql = await ready();
  if (!sql) return 0;
  const until = s.closedAt ? new Date(s.closedAt) : new Date();
  const [r] = await sql<{ c: number }[]>`
    select coalesce(sum(coalesce((external->'payment'->>'pendingCents')::int, total_cents)), 0)::int as c from orders
    where store_slug = ${storeSlug} and status = 'finalizado' and courier_id is not null
      and payment_method = 'dinheiro' and payment_status = 'na_entrega'
      and (settlement_id is null or settlement_id in (select id from courier_settlements where settled_at > ${until}))
      and created_at >= ${new Date(s.openedAt)} and created_at <= ${until}`;
  return r.c;
}

async function salesOf(storeSlug: string, s: CashSession): Promise<Sales> {
  const sql = await ready();
  if (!sql) return { byMethod: [], pendingCount: 0, pendingCents: 0 };
  const until = s.closedAt ? new Date(s.closedAt) : new Date();
  // iFood cobrado na porta: o método leva o que se recebe (pendente); o que o cliente já pagou no app fica em "ifood"
  const rows = await sql<{ method: Sales["byMethod"][number]["method"]; paid: boolean; count: number; cents: number }[]>`
    with o as (
      select origin, payment_method, total_cents, (payment_status = 'aprovado' or status = 'finalizado') as paid,
        case when origin in ('ifood', '99food') and payment_method not in ('ifood', '99food') then (external->'payment'->>'pendingCents')::int end as due
      from orders
      where store_slug = ${storeSlug} and status <> 'cancelado'
        -- rodada de mesa não conta aqui: o recebimento da comanda é um lançamento do caixa
        and tab_id is null
        and payment_status in ('aprovado', 'na_entrega')
        and created_at >= ${new Date(s.openedAt)} and created_at <= ${until}
    )
    select method, paid, sum(n)::int as count, sum(cents)::int as cents from (
      select payment_method as method, paid, 1 as n, coalesce(due, total_cents) as cents from o
      union all
      select origin, paid, 0, total_cents - due from o where due < total_cents
    ) x
    group by 1, 2`;
  const paid = rows.filter((r) => r.paid);
  const pending = rows.filter((r) => !r.paid);
  return {
    byMethod: paid.map(({ method, count, cents }) => ({ method, count, cents })),
    pendingCount: pending.reduce((t, r) => t + r.count, 0),
    pendingCents: pending.reduce((t, r) => t + r.cents, 0),
  };
}

export async function viewSession(storeSlug: string, session: CashSession): Promise<SessionView> {
  const [all, sales, courierCash] = await Promise.all([entriesOf(storeSlug, session.id), salesOf(storeSlug, session), withCouriers(storeSlug, session)]);
  // cancelados aparecem na lista, mas não entram na conta
  const entries = all.filter((e) => !e.canceledAt);
  const salesCents = sales.byMethod.reduce((t, s) => t + s.cents, 0);
  const inCents = entries.filter((e) => e.kind === "entrada").reduce((t, e) => t + e.amountCents, 0);
  const outCents = entries.filter((e) => e.kind === "saida").reduce((t, e) => t + e.amountCents, 0);
  // gaveta: troco inicial + dinheiro das vendas + entradas em dinheiro − saídas em dinheiro,
  // menos o dinheiro de entregas que ainda está com os motoboys (entra no acerto)
  const drawerCents =
    -courierCash +
    session.openingCents +
    (sales.byMethod.find((x) => x.method === "dinheiro")?.cents ?? 0) +
    entries.filter((e) => e.method === "dinheiro").reduce((t, e) => t + (e.kind === "entrada" ? e.amountCents : -e.amountCents), 0);
  return { session, entries: all, sales, salesCents, inCents, outCents, drawerCents, withCouriersCents: courierCash };
}

export async function addCash(storeSlug: string, e: Omit<CashEntry, "id" | "createdAt" | "canceledBy" | "canceledAt">) {
  const open = await currentSession(storeSlug);
  if (!open) throw new CashError("Abra o caixa antes de lançar.");
  const sql = await ready();
  if (!sql) {
    mem.entries.push({ ...e, storeSlug, sessionId: open.id, id: String(Date.now()), createdAt: new Date().toISOString(), canceledBy: null, canceledAt: null });
    return;
  }
  await sql`insert into cash_entries (store_slug, session_id, kind, reason, description, method, amount_cents, created_by)
    values (${storeSlug}, ${open.id}::bigint, ${e.kind}, ${e.reason}, ${e.description}, ${e.method}, ${e.amountCents}, ${e.createdBy})`;
}

/** Cancela um lançamento do caixa aberto. Nada é apagado: fica quem cancelou e quando. */
export async function cancelCash(storeSlug: string, id: string, by: string) {
  const open = await currentSession(storeSlug);
  if (!open) throw new CashError("Caixa fechado não muda mais.");
  const sql = await ready();
  if (!sql) {
    const e = mem.entries.find((x) => x.storeSlug === storeSlug && x.id === id && x.sessionId === open.id && !x.canceledAt);
    if (e) Object.assign(e, { canceledBy: by, canceledAt: new Date().toISOString() });
    return;
  }
  if (!/^\d{1,18}$/.test(id)) return;
  await sql`update cash_entries set canceled_by = ${by}, canceled_at = now()
    where store_slug = ${storeSlug} and id = ${id}::bigint and session_id = ${open.id}::bigint and canceled_at is null`;
}

/** Fecha com a contagem da gaveta. O esperado é calculado na hora e fica gravado. */
export async function closeSession(storeSlug: string, countedCents: number, note: string, by: string): Promise<CashSession> {
  const open = await currentSession(storeSlug);
  if (!open) throw new CashError("O caixa já está fechado.");
  const closing = { ...open, closedAt: new Date().toISOString() };
  const view = await viewSession(storeSlug, closing);
  const done = { ...closing, closedBy: by, expectedCents: view.drawerCents, countedCents, note };
  const sql = await ready();
  if (!sql) {
    Object.assign(mem.sessions.find((s) => s.id === open.id)!, done);
    return done;
  }
  const r = await sql`update cash_sessions set closed_at = ${new Date(closing.closedAt)}, closed_by = ${by}, expected_cents = ${view.drawerCents}, counted_cents = ${countedCents}, note = ${note}
    where id = ${open.id}::bigint and closed_at is null`;
  if (r.count === 0) throw new CashError("O caixa já foi fechado por outra pessoa.");
  return done;
}
