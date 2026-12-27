// Camada de dados. Hoje lê os dados de exemplo; quando o Supabase entrar,
// só este arquivo muda (as consultas passam a filtrar por tenant_id e as
// políticas de RLS garantem que cada loja só vê o que é dela).
// As telas não importam mock.ts diretamente: sempre passam por aqui.
import * as mock from "./mock";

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
  return { rule: clone(mock.courierPayRule), couriers: clone(mock.couriers), shift: clone(mock.currentShift) };
}
export async function getCustomers() {
  return clone(mock.customers);
}
export async function getFinance() {
  return {
    categories: clone(mock.expenseCategories),
    invoices: clone(mock.invoices),
    months: clone(mock.monthResults),
  };
}
