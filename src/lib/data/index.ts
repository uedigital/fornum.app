// Camada de dados. Hoje lê os dados de exemplo; quando o Supabase entrar,
// só este arquivo muda (as consultas passam a filtrar por tenant_id e as
// políticas de RLS garantem que cada loja só vê o que é dela).
// As telas não importam mock.ts diretamente: sempre passam por aqui.
import * as mock from "./mock";
import { connection } from "next/server";
import { lastChecks } from "./courier-checks";
import { courierByToken, courierOrders, listCouriers, listSettlements, shiftTotals } from "./couriers";
import { diningOf, getFlags, publicSub } from "./flags";
import { loadMenu } from "./menu";
import { listSignups } from "./orders";
import type { Shift, ShiftCourier } from "../types";

const clone = <T>(v: T): T => structuredClone(v);

export async function getStoreBySlug(slug: string) {
  return slug === mock.store.slug ? clone(mock.store) : null;
}
/** Slug da loja de um subdomínio: o público (hugopizza) ou o próprio slug (endereço antigo). */
export async function storeOfSub(sub: string) {
  const { slug } = mock.store;
  return sub !== slug && sub === (await publicSub(slug)) ? slug : sub;
}
export async function getCurrentStore() {
  return clone(mock.store);
}
/** Tabela de entrega salva da loja (faixas de km e regras). */
export async function getDelivery(storeSlug: string = mock.store.slug) {
  await connection();
  return (await getFlags(storeSlug)).delivery;
}
/** Cardápio salvo da loja (banco). Lido a cada pedido de página, para o cliente ver na hora o que a loja mudou. */
export async function getMenu(storeSlug: string = mock.store.slug) {
  await connection();
  return loadMenu(storeSlug);
}
/** Turno do gestor de pedidos. Com o exemplo desligado, só entra o que é real (os pedidos do banco chegam pela consulta do kanban). */
export async function getShiftBoard() {
  await connection();
  const { demo } = await getFlags(mock.store.slug);
  return {
    demo,
    orders: demo ? clone(mock.orders) : [],
    threads: demo ? clone(mock.waThreads) : [],
    couriers: await listCouriers(mock.store.slug),
    customers: demo ? clone(mock.customers) : [],
    nowMin: mock.NOW_MIN,
    finalizedToday: demo ? mock.FINALIZED_TODAY : 0,
  };
}
/** Motoboys e acerto do turno: os reais vêm do banco; com os exemplos ligados, os de exemplo vêm junto. */
export async function getCourierShift() {
  await connection();
  const slug = mock.store.slug;
  const [couriers, totals, { demo, courierRule }, settlements] = await Promise.all([listCouriers(slug), shiftTotals(slug), getFlags(slug), listSettlements(slug)]);
  const real: ShiftCourier[] = totals
    .filter((t) => couriers.some((c) => c.id === t.courier_id))
    .map((t) => ({ courierId: t.courier_id, deliveries: t.deliveries, cashReceivedCents: t.cash_cents, settled: false }));
  const day = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  return {
    rule: courierRule,
    settlements,
    couriers,
    shift: { id: "hoje", label: `Turno de ${day}`, openedAt: "", couriers: [...real, ...(demo ? clone(mock.currentShift.couriers) : [])] } satisfies Shift,
    locations: demo ? clone(mock.courierLocations) : [],
    storeLocation: clone(mock.storeLocation),
  };
}

/** App do motoboy: link pessoal (token), sem senha. A loja pode trocar o link a qualquer momento. */
export async function getCourierApp(token: string) {
  await connection();
  const courier = await courierByToken(token);
  if (!courier) return null;
  const check = (await lastChecks(courier.storeSlug)).find((c) => c.courierId === courier.id) ?? null;
  const { courierRule } = await getFlags(courier.storeSlug);
  const base = { token, check, store: clone(mock.store), rule: courier.example ? clone(mock.courierPayRule) : courierRule };
  if (courier.example) {
    // motoboy de exemplo: pedidos de exemplo, código conferido na tela
    const orders = [...mock.orders, ...mock.marketplaceOrders].filter((o) => o.courierId === courier.id && o.status === "entrega");
    const phone = (cid: string) => mock.customers.find((c) => c.id === cid)?.phone ?? "";
    const shift = mock.currentShift.couriers.find((c) => c.courierId === courier.id);
    return {
      ...base,
      courier: { id: courier.id, name: courier.name, phone: courier.phone, token: courier.token },
      shiftLabel: mock.currentShift.label,
      orders: clone(orders).map((o) => ({ order: o, code: mock.marketplaceCodes[o.id] ?? phone(o.customerId).replace(/\D/g, "").slice(-4) })),
      done: clone(shift?.deliveries ?? []).map((d) => ({ ...d, how: "código" })),
    };
  }
  // motoboy real: o código do cliente é conferido no servidor e não vem para o celular
  const { open, done } = await courierOrders(courier.storeSlug, courier.id);
  const day = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  return {
    ...base,
    courier: { id: courier.id, name: courier.name, phone: courier.phone, token: courier.token },
    shiftLabel: `Turno de ${day}`,
    orders: open.map((o) => ({ order: o, code: null as string | null })),
    done: done.map((d) => ({ orderCode: d.order.code, payoutCents: d.order.courierPayoutCents, how: d.proof })),
  };
}

/** Formas de atendimento e salão salvos da loja (menu, configurações, cozinha). */
export async function getDiningSettings(storeSlug: string = mock.store.slug) {
  await connection();
  return diningOf(await getFlags(storeSlug));
}
export async function getDining() {
  const [menu, flags] = await Promise.all([getMenu(), getFlags(mock.store.slug)]);
  return { settings: diningOf(flags), products: menu.products, categories: menu.categories, menu };
}

export async function getCustomers(storeSlug: string) {
  // cadastros do cardápio (banco) primeiro; os de exemplo depois, sem repetir telefone
  const [signups, { demo }] = await Promise.all([listSignups(storeSlug), getFlags(storeSlug)]);
  if (!demo) return signups;
  const known = new Set(signups.map((c) => c.phone.replace(/\D/g, "")));
  return [...signups, ...clone(mock.customers).filter((c) => !known.has(c.phone.replace(/\D/g, "")))];
}
export async function getFinance() {
  return {
    categories: clone(mock.expenseCategories),
    invoices: clone(mock.invoices),
    months: clone(mock.monthResults),
  };
}
