// Conferência do motoboy: antes de sair, ele marca que recebeu cada pedido. Fica gravado
// com a hora, para a loja saber quem levou o quê. Só no servidor.

import { ready } from "@/lib/db";

export interface CourierCheck {
  courierId: string;
  orderCodes: string[];
  checkedAt: string;
}

const g = globalThis as typeof globalThis & { __fornumChecks?: (CourierCheck & { storeSlug: string })[] };
const mem = (g.__fornumChecks ??= []);

export async function saveCheck(storeSlug: string, courierId: string, orderCodes: string[], ip: string | null): Promise<CourierCheck> {
  const sql = await ready();
  const c = { courierId, orderCodes, checkedAt: new Date().toISOString() };
  if (!sql) {
    mem.unshift({ ...c, storeSlug });
    return c;
  }
  const [r] = await sql<{ checked_at: Date }[]>`
    insert into courier_checks (store_slug, courier_id, order_codes, ip) values (${storeSlug}, ${courierId}, ${orderCodes}, ${ip})
    returning checked_at`;
  return { ...c, checkedAt: r.checked_at.toISOString() };
}

/** Última conferência de cada motoboy nas últimas 18 horas. */
export async function lastChecks(storeSlug: string): Promise<CourierCheck[]> {
  const sql = await ready();
  if (!sql) {
    const seen = new Set<string>();
    return mem.filter((c) => c.storeSlug === storeSlug && !seen.has(c.courierId) && seen.add(c.courierId)).map(({ storeSlug: _s, ...c }) => c);
  }
  const rows = await sql<{ courier_id: string; order_codes: string[]; checked_at: Date }[]>`
    select distinct on (courier_id) courier_id, order_codes, checked_at from courier_checks
    where store_slug = ${storeSlug} and checked_at > now() - interval '18 hours'
    order by courier_id, checked_at desc`;
  return rows.map((r) => ({ courierId: r.courier_id, orderCodes: r.order_codes, checkedAt: r.checked_at.toISOString() }));
}
