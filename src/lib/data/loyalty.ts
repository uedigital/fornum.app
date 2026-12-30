// Fidelização no banco: extrato do cashback e o que entra no pedido. Só no servidor.
// Toda mexida no saldo de um telefone roda numa transação com trava por loja + telefone,
// para o mesmo crédito não ser gasto duas vezes em pedidos feitos ao mesmo tempo.
// Dentro da transação só se usa `tx`: o pool é pequeno (3) e pedir outra conexão ali trava tudo.

import type { TransactionSql } from "postgres";
import { ready } from "@/lib/db";
import { money } from "@/lib/money";
import type { CashbackSettings } from "@/lib/loyalty";
import { cashbackOf, getFlags } from "./flags";
import type { CheckedOrder } from "./orders";

const digits = (s: string) => s.replace(/\D/g, "");
/** Pix vence em 30 minutos: depois disso o que ficou reservado num pedido não pago volta. */
const HOLD_MIN = 35;

type Tx = TransactionSql;
interface Lot { id: string; cents: number }

async function locked<T>(store: string, phone: string, run: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = (await ready())!;
  return (await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`${store}|${phone}`}, 724002))`;
    return run(tx);
  })) as T;
}

/** Tira do saldo, do crédito que vence primeiro. Devolve de quais entradas saiu. */
async function take(tx: Tx, store: string, phone: string, cents: number, first?: string): Promise<Lot[]> {
  const rows = await tx<{ id: string; remaining_cents: number }[]>`
    select id::text, remaining_cents from loyalty_ledger
    where store_slug = ${store} and phone = ${phone} and remaining_cents > 0 and (expires_at > now() or id = ${first ?? null}::bigint)
    order by (id = ${first ?? null}::bigint) desc nulls last, expires_at, loyalty_ledger.id`;
  const lots: Lot[] = [];
  let left = cents;
  for (const r of rows) {
    if (left <= 0) break;
    const n = Math.min(left, r.remaining_cents);
    await tx`update loyalty_ledger set remaining_cents = remaining_cents - ${n} where id = ${r.id}::bigint`;
    lots.push({ id: r.id, cents: n });
    left -= n;
  }
  return lots;
}

async function expire(tx: Tx, store: string, phone: string) {
  const rows = await tx<{ id: string; remaining_cents: number; expires_at: Date; order_code: string | null }[]>`
    select id::text, remaining_cents, expires_at, order_code from loyalty_ledger
    where store_slug = ${store} and phone = ${phone} and remaining_cents > 0 and expires_at <= now()`;
  for (const r of rows) {
    await tx`update loyalty_ledger set remaining_cents = 0 where id = ${r.id}::bigint`;
    await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, order_code, reason, actor, lots)
      values (${store}, ${phone}, 'vencimento', ${-r.remaining_cents}, ${r.order_code},
        ${`Crédito venceu em ${r.expires_at.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}, 'sistema', ${tx.json([{ id: r.id, cents: r.remaining_cents }] as never)})`;
  }
}

/** Devolve o que um pedido gastou (cancelado, pagamento não concluído ou refeito). */
async function returnUse(tx: Tx, store: string, phone: string, code: string, why: string, actor: string) {
  const uses = await tx<{ id: string; amount_cents: number; lots: Lot[] | null }[]>`
    select id::text, amount_cents, lots from loyalty_ledger
    where store_slug = ${store} and phone = ${phone} and order_code = ${code} and kind = 'uso' and reversed_at is null`;
  for (const u of uses) {
    const cents = -u.amount_cents;
    // vale até a data original do crédito mais curto, com pelo menos 7 dias para dar tempo de usar
    const ids = (u.lots ?? []).map((l) => l.id);
    const [{ until }] = await tx<{ until: Date }[]>`
      select greatest(coalesce(min(expires_at), now()), now() + interval '7 days') as until from loyalty_ledger where id in ${tx(ids.length ? ids : ["0"])}`;
    await tx`update loyalty_ledger set reversed_at = now() where id = ${u.id}::bigint`;
    await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, remaining_cents, expires_at, order_code, reason, actor)
      values (${store}, ${phone}, 'estorno', ${cents}, ${cents}, ${until}, ${code}, ${why}, ${actor})`;
  }
}

/** Solta o que ficou preso em pedido que não foi pago (Pix vencido, cartão recusado ou abandonado). */
async function releaseStale(tx: Tx, store: string, phone: string) {
  const stale = await tx<{ order_code: string }[]>`
    select distinct l.order_code from loyalty_ledger l
    left join orders o on o.store_slug = l.store_slug and o.code = l.order_code
    where l.store_slug = ${store} and l.phone = ${phone} and l.kind = 'uso' and l.reversed_at is null
      and ((o.code is null and l.created_at < now() - make_interval(mins => ${HOLD_MIN}))
        or o.payment_status = 'recusado'
        or (o.payment_status = 'aguardando' and o.updated_at < now() - make_interval(mins => ${HOLD_MIN})))`;
  for (const s of stale) await returnUse(tx, store, phone, s.order_code, `Pagamento do pedido ${s.order_code} não foi concluído`, "sistema");
}

async function tidy(tx: Tx, store: string, phone: string) {
  await releaseStale(tx, store, phone);
  await expire(tx, store, phone);
}

async function balanceIn(tx: Tx, store: string, phone: string) {
  const [r] = await tx<{ n: number; next: Date | null }[]>`
    select coalesce(sum(remaining_cents), 0)::int as n, min(expires_at) filter (where remaining_cents > 0) as next
    from loyalty_ledger where store_slug = ${store} and phone = ${phone} and expires_at > now()`;
  return { cents: r.n, nextExpiry: r.next?.toISOString() ?? null };
}

// ---------- o que entra no pedido ----------

export interface Benefits {
  balanceCents: number;
  /** quanto dá para usar neste pedido (0 quando não chega no mínimo) */
  usableCents: number;
  cashbackCents: number;
  totalCents: number;
  note: string | null;
}

export interface BenefitInput { subtotalCents: number; feeCents: number; useCashback: boolean }

async function compute(tx: Tx, store: string, phone: string, cb: CashbackSettings, i: BenefitInput): Promise<Benefits> {
  const { cents: balanceCents } = await balanceIn(tx, store, phone);
  let note: string | null = null;
  // o saldo nunca passa do total dos itens: a entrega é sempre paga e não existe troco
  let usableCents = Math.min(balanceCents, i.subtotalCents);
  if (balanceCents > 0 && i.subtotalCents < cb.minOrderCents) {
    usableCents = 0;
    note = `O cashback vale em pedidos a partir de ${money(cb.minOrderCents)} em itens.`;
  }
  const cashbackCents = i.useCashback ? usableCents : 0;
  return { balanceCents, usableCents, cashbackCents, totalCents: i.subtotalCents + i.feeCents - cashbackCents, note };
}

/** Só para mostrar no pagamento: não reserva nada. */
export async function quoteBenefits(store: string, phone: string, i: BenefitInput): Promise<Benefits | null> {
  if (!(await ready())) return null;
  const p = digits(phone);
  const cb = cashbackOf(await getFlags(store));
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    return compute(tx, store, p, cb, i);
  });
}

/**
 * Aplica no pedido o que o servidor calculou e reserva o saldo para o código dele.
 * Muda `order` (cashback e total). O que o navegador mandou de valores é ignorado.
 */
export async function applyLoyalty(store: string, order: CheckedOrder, phone: string, o: { useCashback: boolean }): Promise<string | null> {
  const sql = await ready();
  if (!sql) return null;
  const p = digits(phone);
  const [sent] = await sql`select 1 from orders where store_slug = ${store} and code = ${order.code} and (payment_status = 'aprovado' or status <> 'analise')`;
  if (sent) return "Este pedido já foi enviado.";
  const cb = cashbackOf(await getFlags(store));
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    await returnUse(tx, store, p, order.code, `Pedido ${order.code} refeito`, "sistema");
    const b = await compute(tx, store, p, cb, { subtotalCents: order.subtotalCents, feeCents: order.feeCents, useCashback: o.useCashback });
    if (b.cashbackCents > 0) {
      const lots = await take(tx, store, p, b.cashbackCents);
      await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, order_code, reason, actor, lots)
        values (${store}, ${p}, 'uso', ${-b.cashbackCents}, ${order.code}, ${`Usado no pedido ${order.code}`}, 'cliente (cardápio)', ${tx.json(lots as never)})`;
    }
    order.cashbackCents = b.cashbackCents;
    order.totalCents = b.totalCents;
    return null;
  });
}

/** O pagamento não saiu na hora (cartão recusado, Mercado Pago fora): devolve o reservado. */
export async function releaseOrder(store: string, code: string, phone: string) {
  if (!(await ready())) return;
  const p = digits(phone);
  await locked(store, p, (tx) => returnUse(tx, store, p, code, `Pagamento do pedido ${code} não foi concluído`, "sistema"));
}

/**
 * Acerta o extrato com a situação do pedido. Pode ser chamada várias vezes:
 * finalizado gera o crédito uma vez; cancelado desfaz o crédito e devolve o que foi usado.
 */
export async function settleOrderLoyalty(store: string, code: string, actor = "sistema") {
  try {
    const sql = await ready();
    if (!sql) return;
    const [o] = await sql<{ status: string; origin: string; customer_phone: string; payment_status: string; items: { qty: number; unitCents: number }[]; cashback_cents: number }[]>`
      select status, origin, customer_phone, payment_status, items, cashback_cents from orders where store_slug = ${store} and code = ${code}`;
    // iFood nunca gera nem usa; balcão também fica fora (cashback é do cardápio e do telefone)
    if (!o || (o.origin !== "cardapio" && o.origin !== "telefone")) return;
    const phone = digits(o.customer_phone);
    if (phone.length < 10) return;
    const cb = cashbackOf(await getFlags(store));
    await locked(store, phone, async (tx) => {
      await expire(tx, store, phone);
      if (o.status === "cancelado") {
        await returnUse(tx, store, phone, code, `Pedido ${code} cancelado: devolução do usado`, actor);
        const [c] = await tx<{ id: string; amount_cents: number }[]>`
          select id::text, amount_cents from loyalty_ledger where store_slug = ${store} and order_code = ${code} and kind = 'credito' and reversed_at is null`;
        if (!c) return;
        // tira primeiro do próprio crédito; o que já tiver sido gasto sai do resto do saldo
        const lots = await take(tx, store, phone, c.amount_cents, c.id);
        const got = lots.reduce((t, l) => t + l.cents, 0);
        const short = c.amount_cents - got;
        await tx`update loyalty_ledger set reversed_at = now() where id = ${c.id}::bigint`;
        await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, order_code, reason, actor, lots)
          values (${store}, ${phone}, 'estorno', ${-got}, ${code},
            ${`Pedido ${code} cancelado: estorno do crédito gerado${short > 0 ? ` (${money(short)} já não estavam no saldo)` : ""}`}, ${actor}, ${tx.json(lots as never)})`;
        return;
      }
      if (o.status !== "finalizado" || !cb.enabled || !["aprovado", "na_entrega"].includes(o.payment_status)) return;
      // sobre os itens que o cliente pagou: sem a entrega e sem o cashback usado
      const base = o.items.reduce((t, l) => t + l.qty * l.unitCents, 0) - o.cashback_cents;
      const cents = Math.floor((base * cb.pct) / 100);
      if (cents <= 0) return;
      await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, remaining_cents, expires_at, order_code, reason, actor)
        values (${store}, ${phone}, 'credito', ${cents}, ${cents}, now() + make_interval(days => ${cb.days}), ${code}, ${`Pedido ${code} finalizado: ${cb.pct}% dos itens`}, ${actor})
        on conflict (store_slug, order_code) where kind = 'credito' and reversed_at is null do nothing`;
    });
  } catch (e) {
    // o pedido não pode travar por causa da fidelidade
    console.error("[fidelidade]", e);
  }
}

// ---------- extrato e ajuste ----------

export interface LedgerRow { id: string; kind: string; amountCents: number; orderCode: string | null; reason: string; actor: string; createdAt: string; expiresAt: string | null }
export interface Statement { balanceCents: number; nextExpiry: string | null; rows: LedgerRow[] }

export async function statement(store: string, phone: string): Promise<Statement> {
  const p = digits(phone);
  if (!(await ready()) || p.length < 10) return { balanceCents: 0, nextExpiry: null, rows: [] };
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    const b = await balanceIn(tx, store, p);
    const rows = await tx<{ id: string; kind: string; amount_cents: number; order_code: string | null; reason: string; actor: string; created_at: Date; expires_at: Date | null }[]>`
      select id::text, kind, amount_cents, order_code, reason, actor, created_at, expires_at from loyalty_ledger
      where store_slug = ${store} and phone = ${p} order by loyalty_ledger.id desc limit 100`;
    return {
      balanceCents: b.cents,
      nextExpiry: b.nextExpiry,
      rows: rows.map((r) => ({ id: r.id, kind: r.kind, amountCents: r.amount_cents, orderCode: r.order_code, reason: r.reason, actor: r.actor, createdAt: r.created_at.toISOString(), expiresAt: r.expires_at?.toISOString() ?? null })),
    };
  });
}

/** Ajuste manual do Administrador, sempre com motivo. Negativo não deixa o saldo abaixo de zero. */
export async function adjustBalance(store: string, phone: string, cents: number, reason: string, actor: string): Promise<string | null> {
  if (!(await ready())) return "Banco de dados não configurado.";
  const p = digits(phone);
  const cb = cashbackOf(await getFlags(store));
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    if (cents > 0) {
      await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, remaining_cents, expires_at, reason, actor)
        values (${store}, ${p}, 'ajuste', ${cents}, ${cents}, now() + make_interval(days => ${cb.days}), ${reason}, ${actor})`;
      return null;
    }
    const { cents: has } = await balanceIn(tx, store, p);
    if (-cents > has) return `O saldo é ${money(has)}: não dá para tirar mais que isso.`;
    const lots = await take(tx, store, p, -cents);
    await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, reason, actor, lots)
      values (${store}, ${p}, 'ajuste', ${cents}, ${reason}, ${actor}, ${tx.json(lots as never)})`;
    return null;
  });
}

/** "Você ganhou R$ X, vale até DD/MM" no acompanhamento. */
export async function earnedByOrder(store: string, code: string): Promise<{ cents: number; expiresAt: string } | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{ amount_cents: number; expires_at: Date }[]>`
    select amount_cents, expires_at from loyalty_ledger where store_slug = ${store} and order_code = ${code} and kind = 'credito' and reversed_at is null`;
  return r ? { cents: r.amount_cents, expiresAt: r.expires_at.toISOString() } : null;
}
