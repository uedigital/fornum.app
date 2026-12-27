// Camada de dados. Hoje lê os dados de exemplo; quando o Supabase entrar,
// só este arquivo muda (as consultas passam a filtrar por tenant_id e as
// políticas de RLS garantem que cada loja só vê o que é dela).
// As telas não importam mock.ts diretamente: sempre passam por aqui.
import * as mock from "./mock";
import type { Customer, CustomerSignup } from "@/lib/types";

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
  return { settings: clone(mock.diningSettings), sessions: clone(mock.tableSessions), products: clone(mock.products) };
}

// Cadastros feitos no cardápio. No protótipo ficam na memória do servidor
// (somem quando a Vercel reinicia); com o Supabase viram um upsert na tabela
// customers por (tenant_id, phone).
// globalThis: a rota da API e as páginas carregam cópias separadas deste módulo.
const g = globalThis as typeof globalThis & { __fornumSignups?: Map<string, Customer> };
const signups = (g.__fornumSignups ??= new Map<string, Customer>());

export async function getCustomers() {
  const base = clone(mock.customers).filter((c) => !signups.has(digits(c.phone)));
  return [...[...signups.values()].map(clone).reverse(), ...base];
}

const digits = (s: string) => s.replace(/\D/g, "");
const fmtPhone = (d: string) => `(${d.slice(0, 2)}) ${d.length === 11 ? `${d.slice(2, 7)}-${d.slice(7)}` : `${d.slice(2, 6)}-${d.slice(6)}`}`;

/** Grava ou atualiza o cliente pela chave WhatsApp. Guarda quando e com que texto aceitou promoções. */
export async function upsertCustomerSignup(storeSlug: string, s: CustomerSignup, optInText: string) {
  if (storeSlug !== mock.store.slug) return null;
  const key = digits(s.phone);
  const existing = signups.get(key) ?? clone(mock.customers.find((c) => digits(c.phone) === key));
  const now = new Date().toISOString();
  const optInChanged = !existing || existing.marketingOptIn !== s.marketingOptIn;
  const c: Customer = {
    id: existing?.id ?? `c_${key}`,
    name: `${s.firstName} ${s.lastName}`,
    phone: fmtPhone(key),
    email: s.email,
    orders: existing?.orders ?? 0,
    lastOrder: existing?.lastOrder ?? null,
    avgTicketCents: existing?.avgTicketCents ?? 0,
    totalCents: existing?.totalCents ?? 0,
    segment: existing?.segment === "novo_contato" || !existing ? "novo_contato" : existing.segment,
    since: existing?.since,
    addresses: existing?.addresses ?? [],
    notes: existing?.notes,
    registered: true,
    source: existing?.source ?? "cardapio",
    marketingOptIn: s.marketingOptIn,
    optInAt: optInChanged ? (s.marketingOptIn ? now : undefined) : existing?.optInAt,
    optInText: s.marketingOptIn ? (optInChanged ? optInText : existing?.optInText ?? optInText) : undefined,
  };
  signups.set(key, c);
  return c;
}
export async function getFinance() {
  return {
    categories: clone(mock.expenseCategories),
    invoices: clone(mock.invoices),
    months: clone(mock.monthResults),
  };
}
