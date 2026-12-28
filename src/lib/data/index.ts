// Camada de dados. Hoje lê os dados de exemplo; quando o Supabase entrar,
// só este arquivo muda (as consultas passam a filtrar por tenant_id e as
// políticas de RLS garantem que cada loja só vê o que é dela).
// As telas não importam mock.ts diretamente: sempre passam por aqui.
import * as mock from "./mock";
import { listSignups } from "./orders";

const clone = <T>(v: T): T => structuredClone(v);

export async function getStoreBySlug(slug: string) {
  return slug === mock.store.slug ? clone(mock.store) : null;
}
export async function getCurrentStore() {
  return clone(mock.store);
}
export async function getDelivery() {
  return { bands: clone(mock.distanceBands), settings: clone(mock.deliverySettings) };
}
export async function getMenu() {
  return {
    categories: clone(mock.categories),
    products: clone(mock.products),
    complements: clone(mock.complements),
    pizzaRules: clone(mock.pizzaRules),
  };
}
export async function getShiftBoard() {
  return {
    orders: clone(mock.orders),
    threads: clone(mock.waThreads),
    couriers: clone(mock.couriers),
    customers: clone(mock.customers),
    nowMin: mock.NOW_MIN,
    finalizedToday: mock.FINALIZED_TODAY,
  };
}
export async function getCourierShift() {
  return {
    rule: clone(mock.courierPayRule),
    couriers: clone(mock.couriers),
    shift: clone(mock.currentShift),
    locations: clone(mock.courierLocations),
    storeLocation: clone(mock.storeLocation),
  };
}
/** App do motoboy: link pessoal (token), sem senha. A loja pode trocar o link a qualquer momento. */
export async function getCourierApp(token: string) {
  const courier = mock.couriers.find((c) => c.token === token);
  if (!courier) return null;
  const orders = [...mock.orders, ...mock.marketplaceOrders].filter((o) => o.courierId === courier.id && o.status === "entrega");
  const phone = (cid: string) => mock.customers.find((c) => c.id === cid)?.phone ?? "";
  const shift = mock.currentShift.couriers.find((c) => c.courierId === courier.id);
  return {
    courier: clone(courier),
    store: clone(mock.store),
    rule: clone(mock.courierPayRule),
    shiftLabel: mock.currentShift.label,
    // o código esperado vai junto só neste protótipo; no sistema real a conferência é no servidor
    orders: clone(orders).map((o) => ({ order: o, code: mock.marketplaceCodes[o.id] ?? phone(o.customerId).replace(/\D/g, "").slice(-4) })),
    done: clone(shift?.deliveries ?? []),
  };
}

export async function getDining() {
  return { settings: clone(mock.diningSettings), sessions: clone(mock.tableSessions), products: clone(mock.products), categories: clone(mock.categories) };
}

export async function getCustomers(storeSlug: string) {
  // cadastros do cardápio (banco) primeiro; os de exemplo depois, sem repetir telefone
  const signups = await listSignups(storeSlug);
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
