// Roleta de prêmios no banco: quem pode girar, o sorteio e as contas. Só no servidor.
// O sorteio é daqui, com o gerador do Node (crypto): a animação do cardápio só mostra o resultado.

import { randomInt } from "node:crypto";
import { ready } from "@/lib/db";
import { ddmm, pickSlice, prizeLabel, rouletteVisible, weekStart, type Prize, type RouletteSettings, type Slice, type WheelId } from "@/lib/loyalty";
import { getFlags, rouletteOf } from "./flags";
import { locked } from "./loyalty";

/** Sorteia uma fatia seguindo as chances. */
export const drawSlice = (slices: Slice[]) => pickSlice(slices, randomInt(100));

/** Soma estimada dos prêmios usados desde segunda-feira (pedidos cancelados ou não pagos ficam fora). */
export async function weekSpent(store: string): Promise<number> {
  const sql = await ready();
  if (!sql) return 0;
  const [r] = await sql<{ n: number }[]>`
    select coalesce(sum((s.prize->>'costCents')::int), 0)::int as n from roulette_spins s
    join orders o on o.store_slug = s.store_slug and o.code = s.used_order
    where s.store_slug = ${store} and s.used_at >= ${new Date(weekStart(Date.now()))}
      and o.status <> 'cancelado' and o.payment_status in ('aprovado', 'na_entrega')`;
  return r.n;
}

/** O que o cardápio precisa para mostrar a roleta; null = não aparece hoje. */
export interface RouletteOffer {
  autoOpen: boolean;
  autoOpenSeconds: number;
  showOnCounter: boolean;
  spinAgain: boolean;
  spinAgainDays: number;
  /** só quando o dono escolhe mostrar */
  chances: { wheel: WheelId; slices: { label: string; chance: number }[] }[] | null;
}

export async function rouletteOffer(store: string): Promise<RouletteOffer | null> {
  const r = rouletteOf(await getFlags(store));
  if (!r.enabled || !(await ready())) return null;
  if (!rouletteVisible(r, Date.now(), r.weeklyCapCents > 0 ? await weekSpent(store) : 0)) return null;
  return {
    autoOpen: r.autoOpen,
    autoOpenSeconds: r.autoOpenSeconds,
    showOnCounter: r.showOnCounter,
    spinAgain: r.spinAgain,
    spinAgainDays: r.spinAgainDays,
    chances: r.showChances
      ? (["novo", "cliente"] as const).filter((w) => r.wheels[w].enabled).map((w) => ({ wheel: w, slices: r.wheels[w].slices.map((s) => ({ label: prizeLabel(s), chance: s.chance })) }))
      : null,
  };
}

/** "Já é cliente": pediu pelo cardápio do Fornum ou (se o dono quiser) veio importado com pedidos. */
async function wheelFor(store: string, phone: string, r: RouletteSettings): Promise<WheelId> {
  const sql = (await ready())!;
  const [hit] = await sql`
    select 1 where exists (select 1 from orders where store_slug = ${store} and customer_phone = ${phone} and origin = 'cardapio'
        and status <> 'cancelado' and payment_status in ('aprovado', 'na_entrega'))
      or (${r.importedCountAsCustomer} and exists (select 1 from customers where store_slug = ${store} and phone = ${phone} and coalesce(ext_orders, 0) > 0))`;
  return hit ? "cliente" : "novo";
}

export interface WonPrize { label: string; expiresAt: string; minCents: number; pixOnly: boolean; notOnPromo: boolean; categories: string[] }

export type SpinAnswer =
  | { ok: false; error: string; prize?: WonPrize }
  | { ok: true; wheel: WheelId; slices: string[]; won?: { index: number; prize: WonPrize } };

const won = (p: Prize, expiresAt: Date): WonPrize => ({ label: prizeLabel(p), expiresAt: expiresAt.toISOString(), minCents: p.minCents, pixOnly: p.pixOnly, notOnPromo: p.notOnPromo, categories: p.categories });

/**
 * Confere se o telefone pode girar (`spin` false) ou gira (`spin` true).
 * Um giro por telefone nas duas roletas; com "girar de novo", um a cada N dias.
 */
export async function playRoulette(store: string, phone: string, spin: boolean): Promise<SpinAnswer> {
  if (!(await ready())) return { ok: false, error: "A roleta não está disponível agora." };
  const flags = await getFlags(store);
  const r = rouletteOf(flags);
  if (!r.enabled || !rouletteVisible(r, Date.now(), r.weeklyCapCents > 0 ? await weekSpent(store) : 0)) return { ok: false, error: "A roleta não está disponível agora." };
  const wheel = await wheelFor(store, phone, r);
  // trava por loja + telefone: dois cliques ao mesmo tempo dão um giro só
  return locked(store, phone, async (tx): Promise<SpinAnswer> => {
    const [last] = await tx<{ prize: Prize; created_at: Date; expires_at: Date; used_order: string | null }[]>`
      select prize, created_at, expires_at, used_order from roulette_spins where store_slug = ${store} and phone = ${phone} order by roulette_spins.id desc limit 1`;
    if (last) {
      const next = last.created_at.getTime() + r.spinAgainDays * 86400_000;
      if (!r.spinAgain || next > Date.now()) {
        const open = !last.used_order && last.expires_at.getTime() > Date.now();
        const when = r.spinAgain ? ` Você pode girar de novo a partir de ${ddmm(new Date(next))}.` : "";
        return open ? { ok: false, error: `Este WhatsApp já girou e o prêmio está guardado.${when}`, prize: won(last.prize, last.expires_at) } : { ok: false, error: `Este WhatsApp já girou a roleta.${when}` };
      }
    }
    if (!r.wheels[wheel].enabled) return { ok: false, error: wheel === "novo" ? "A roleta está valendo só para quem já é cliente." : "A roleta está valendo só para o primeiro pedido pelo cardápio." };
    const slices = r.wheels[wheel].slices;
    const labels = slices.map(prizeLabel);
    if (!spin) return { ok: true, wheel, slices: labels };
    const index = drawSlice(slices);
    const s = slices[index];
    const prize: Prize = { kind: s.kind, value: s.value, minCents: s.minCents, days: s.days, costCents: s.costCents, notOnPromo: r.notOnPromo, pixOnly: r.pixOnly, categories: r.categories };
    const [row] = await tx<{ expires_at: Date }[]>`
      insert into roulette_spins (store_slug, phone, wheel, prize, expires_at)
      values (${store}, ${phone}, ${wheel}, ${tx.json(prize as never)}, now() + make_interval(days => ${s.days}))
      returning expires_at`;
    return { ok: true, wheel, slices: labels, won: { index, prize: won(prize, row.expires_at) } };
  });
}

export interface RouletteResults {
  spins: number;
  used: number;
  newCustomers: number;
  salesCents: number;
  costCents: number;
  costPerNewCents: number;
  weekCents: number;
}

/** Giros dos últimos 30 dias e o que aconteceu com eles. */
export async function rouletteResults(store: string): Promise<RouletteResults> {
  const empty = { spins: 0, used: 0, newCustomers: 0, salesCents: 0, costCents: 0, costPerNewCents: 0, weekCents: 0 };
  const sql = await ready();
  if (!sql) return empty;
  const [r] = await sql<{ spins: number; used: number; news: number; sales: number; cost: number; new_cost: number }[]>`
    select count(*)::int as spins,
      count(o.id)::int as used,
      count(distinct s.phone) filter (where o.id is not null and s.wheel = 'novo')::int as news,
      coalesce(sum(o.total_cents), 0)::int as sales,
      coalesce(sum((s.prize->>'costCents')::int) filter (where o.id is not null), 0)::int as cost,
      coalesce(sum((s.prize->>'costCents')::int) filter (where o.id is not null and s.wheel = 'novo'), 0)::int as new_cost
    from roulette_spins s
    left join orders o on o.store_slug = s.store_slug and o.code = s.used_order and o.status <> 'cancelado' and o.payment_status in ('aprovado', 'na_entrega')
    where s.store_slug = ${store} and s.created_at > now() - interval '30 days'`;
  return { spins: r.spins, used: r.used, newCustomers: r.news, salesCents: r.sales, costCents: r.cost, costPerNewCents: r.news ? Math.round(r.new_cost / r.news) : 0, weekCents: await weekSpent(store) };
}
