// Fidelização no banco: extrato do cashback e o que entra no pedido (cashback e prêmio da roleta). Só no servidor.
// Toda mexida no saldo de um telefone roda numa transação com trava por loja + telefone,
// para o mesmo crédito não ser gasto duas vezes em pedidos feitos ao mesmo tempo.
// Dentro da transação só se usa `tx`: o pool é pequeno (3) e pedir outra conexão ali trava tudo.

import type { TransactionSql } from "postgres";
import { ready } from "@/lib/db";
import { money } from "@/lib/money";
import { applyPrize, prizeLabel, type CashbackSettings, type Prize, type PrizeContext, type PrizeKind } from "@/lib/loyalty";
import type { MenuDoc, MenuPick } from "@/lib/menu-price";
import { cashbackOf, getFlags, rouletteOf } from "./flags";
import type { CheckedOrder } from "./orders";

const digits = (s: string) => s.replace(/\D/g, "");
/** Pix vence em 30 minutos: depois disso o que ficou reservado num pedido não pago volta. */
const HOLD_MIN = 35;

type Tx = TransactionSql;
interface Lot { id: string; cents: number }

export async function locked<T>(store: string, phone: string, run: (tx: Tx) => Promise<T>): Promise<T> {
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
  await tx`
    update roulette_spins s set used_order = null, used_at = null, used_discount_cents = null, expires_at = greatest(s.expires_at, now() + interval '7 days')
    where s.store_slug = ${store} and s.phone = ${phone} and s.used_order is not null and (
      (s.used_at < now() - make_interval(mins => ${HOLD_MIN}) and not exists (select 1 from orders o where o.store_slug = s.store_slug and o.code = s.used_order))
      or exists (select 1 from orders o where o.store_slug = s.store_slug and o.code = s.used_order
        and (o.payment_status = 'recusado' or (o.payment_status = 'aguardando' and o.updated_at < now() - make_interval(mins => ${HOLD_MIN})))))`;
}

/** O prêmio volta para o telefone (pedido cancelado, não pago ou refeito), com pelo menos 7 dias para usar. */
async function returnPrize(tx: Tx, store: string, phone: string, code: string) {
  await tx`update roulette_spins set used_order = null, used_at = null, used_discount_cents = null, expires_at = greatest(expires_at, now() + interval '7 days')
    where store_slug = ${store} and phone = ${phone} and used_order = ${code}`;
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
  /** prêmio da roleta deste telefone: aplicado (cents > 0) ou o motivo de não valer */
  prize: { id: string; kind: PrizeKind; label: string; cents: number; reason: string | null; expiresAt: string } | null;
  totalCents: number;
  note: string | null;
}

/** O que a sacola tem, para as regras do prêmio. Sai do cardápio salvo, não da tela. */
export interface CartFacts { delivery: boolean; hasPromo: boolean; categoryIds: string[] }

export function cartFacts(pedido: unknown, menu: Omit<MenuDoc, "categories">): CartFacts {
  const d = pedido as { type?: string; lines?: { pick?: MenuPick }[] } | null;
  const ids = (d?.lines ?? []).flatMap((l) => (l.pick ? [l.pick.productId, ...((l.pick.kind === "item" && l.pick.flavors) || [])] : []));
  const items = ids.map((id) => menu.products.find((p) => p.id === id)).filter((p) => !!p);
  return { delivery: d?.type === "delivery", hasPromo: items.some((p) => p.promoPriceCents !== null), categoryIds: [...new Set(items.map((p) => p.categoryId))] };
}

export interface BenefitInput extends PrizeContext { useCashback: boolean; categoryNames?: Record<string, string> }

interface Settings { cashback: CashbackSettings; withCashback: boolean }

/** Lido antes da trava (usa o pool). */
async function loyaltySettings(store: string): Promise<Settings> {
  const flags = await getFlags(store);
  return { cashback: cashbackOf(flags), withCashback: rouletteOf(flags).withCashback };
}

/** Um prêmio por pedido: entre os que valem, o de maior desconto. */
async function bestPrize(tx: Tx, store: string, phone: string, i: BenefitInput): Promise<(NonNullable<Benefits["prize"]> & { pixOnly: boolean }) | null> {
  const rows = await tx<{ id: string; prize: Prize; expires_at: Date }[]>`
    select id::text, prize, expires_at from roulette_spins
    where store_slug = ${store} and phone = ${phone} and used_order is null and expires_at > now()
    order by expires_at, roulette_spins.id`;
  const all = rows.map((r) => ({ id: r.id, label: prizeLabel(r.prize), expiresAt: r.expires_at.toISOString(), kind: r.prize.kind, pixOnly: r.prize.pixOnly, ...applyPrize(r.prize, i, (c) => i.categoryNames?.[c] ?? c) }));
  return all.sort((a, b) => b.cents - a.cents)[0] ?? null;
}

async function compute(tx: Tx, store: string, phone: string, s: Settings, i: BenefitInput, noPrize?: string): Promise<Benefits> {
  const { cents: balanceCents } = await balanceIn(tx, store, phone);
  let note: string | null = null;
  const found = await bestPrize(tx, store, phone, i);
  const pixOnly = !!found?.pixOnly && i.onlinePay;
  if (found && found.cents > 0 && !s.withCashback && i.useCashback && balanceCents > 0) {
    found.cents = 0;
    found.reason = "Não vale junto com o cashback. Desmarque o cashback para usar o prêmio.";
  }
  if (found && noPrize) {
    found.cents = 0;
    found.reason = noPrize;
  }
  const prizeCents = found?.cents ?? 0;
  // o saldo nunca passa do que sobra dos itens: a entrega é sempre paga e não existe troco
  const itemsLeft = i.subtotalCents - (found && found.kind !== "frete" ? prizeCents : 0);
  let usableCents = Math.min(balanceCents, itemsLeft);
  if (balanceCents > 0 && i.subtotalCents < s.cashback.minOrderCents) {
    usableCents = 0;
    note = `O cashback vale em pedidos a partir de ${money(s.cashback.minOrderCents)} em itens.`;
  }
  const cashbackCents = i.useCashback ? usableCents : 0;
  // prêmio só do Pix precisa de algo a pagar no Pix; zerado, o pedido iria como pagamento na entrega
  if (pixOnly && prizeCents > 0 && i.subtotalCents + i.feeCents - prizeCents - cashbackCents <= 0) {
    return compute(tx, store, phone, s, i, "Vale só pagando no Pix: deixe um valor a pagar, sem usar o cashback.");
  }
  const prize = found ? { id: found.id, kind: found.kind, label: found.label, cents: found.cents, reason: found.reason, expiresAt: found.expiresAt } : null;
  return { balanceCents, usableCents, cashbackCents, prize, totalCents: i.subtotalCents + i.feeCents - prizeCents - cashbackCents, note };
}

/** Só para mostrar no pagamento: não reserva nada. */
export async function quoteBenefits(store: string, phone: string, i: BenefitInput): Promise<Benefits | null> {
  if (!(await ready())) return null;
  const p = digits(phone);
  const settings = await loyaltySettings(store);
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    return compute(tx, store, p, settings, i);
  });
}

/**
 * Aplica no pedido o que o servidor calculou e reserva o saldo e o prêmio para o código dele.
 * Muda `order` (cashback, prêmio e total). O que o navegador mandou de valores é ignorado.
 */
export async function applyLoyalty(store: string, order: CheckedOrder, phone: string, i: Omit<BenefitInput, "subtotalCents" | "feeCents">): Promise<string | null> {
  const sql = await ready();
  if (!sql) return null;
  const p = digits(phone);
  const [sent] = await sql`select 1 from orders where store_slug = ${store} and code = ${order.code} and (payment_status = 'aprovado' or status <> 'analise')`;
  if (sent) return "Este pedido já foi enviado.";
  const settings = await loyaltySettings(store);
  return locked(store, p, async (tx) => {
    await tidy(tx, store, p);
    await returnUse(tx, store, p, order.code, `Pedido ${order.code} refeito`, "sistema");
    await returnPrize(tx, store, p, order.code);
    const b = await compute(tx, store, p, settings, { ...i, subtotalCents: order.subtotalCents, feeCents: order.feeCents });
    if (b.cashbackCents > 0) {
      const lots = await take(tx, store, p, b.cashbackCents);
      await tx`insert into loyalty_ledger (store_slug, phone, kind, amount_cents, order_code, reason, actor, lots)
        values (${store}, ${p}, 'uso', ${-b.cashbackCents}, ${order.code}, ${`Usado no pedido ${order.code}`}, 'cliente (cardápio)', ${tx.json(lots as never)})`;
    }
    if (b.prize && b.prize.cents > 0) {
      await tx`update roulette_spins set used_order = ${order.code}, used_at = now(), used_discount_cents = ${b.prize.cents} where id = ${b.prize.id}::bigint`;
      order.prizeCents = b.prize.cents;
      order.prizeLabel = b.prize.label;
      order.prizeKind = b.prize.kind;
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
  await locked(store, p, async (tx) => {
    await returnUse(tx, store, p, code, `Pagamento do pedido ${code} não foi concluído`, "sistema");
    await returnPrize(tx, store, p, code);
  });
}

/**
 * Acerta o extrato com a situação do pedido. Pode ser chamada várias vezes:
 * finalizado gera o crédito uma vez; cancelado desfaz o crédito e devolve o que foi usado.
 */
export async function settleOrderLoyalty(store: string, code: string, actor = "sistema") {
  try {
    const sql = await ready();
    if (!sql) return;
    const [o] = await sql<{ status: string; origin: string; customer_phone: string; payment_status: string; items: { qty: number; unitCents: number }[]; cashback_cents: number; prize_cents: number; loyalty: { prizeKind?: string } | null }[]>`
      select status, origin, customer_phone, payment_status, items, cashback_cents, prize_cents, loyalty from orders where store_slug = ${store} and code = ${code}`;
    // iFood nunca gera nem usa; balcão também fica fora (cashback é do cardápio e do telefone)
    if (!o || (o.origin !== "cardapio" && o.origin !== "telefone")) return;
    const phone = digits(o.customer_phone);
    if (phone.length < 10) return;
    const cb = cashbackOf(await getFlags(store));
    await locked(store, phone, async (tx) => {
      await expire(tx, store, phone);
      if (o.status === "cancelado") {
        await returnUse(tx, store, phone, code, `Pedido ${code} cancelado: devolução do usado`, actor);
        await returnPrize(tx, store, phone, code);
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
      // sobre os itens que o cliente pagou: sem a entrega, sem o cashback usado e sem o desconto do prêmio nos itens
      const base = o.items.reduce((t, l) => t + l.qty * l.unitCents, 0) - o.cashback_cents - (o.loyalty?.prizeKind === "frete" ? 0 : o.prize_cents);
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
