// Chaves de operação da loja, guardadas no banco. Só no servidor.

import { ready } from "@/lib/db";

export interface StoreFlags {
  /** mostra os pedidos, conversas, clientes e mesas de exemplo junto com os reais */
  demo: boolean;
}

const g = globalThis as typeof globalThis & { __fornumFlags?: Map<string, StoreFlags> };
const memory = (g.__fornumFlags ??= new Map<string, StoreFlags>());
const DEFAULT: StoreFlags = { demo: true };

export async function getFlags(storeSlug: string): Promise<StoreFlags> {
  const sql = await ready();
  if (!sql) return { ...DEFAULT, ...memory.get(storeSlug) };
  const [row] = await sql<{ data: Partial<StoreFlags> }[]>`select data from store_settings where store_slug = ${storeSlug}`;
  return { ...DEFAULT, ...row?.data };
}

export async function setFlags(storeSlug: string, patch: Partial<StoreFlags>) {
  const next = { ...(await getFlags(storeSlug)), ...patch };
  const sql = await ready();
  if (!sql) {
    memory.set(storeSlug, next);
    return next;
  }
  await sql`
    insert into store_settings (store_slug, data) values (${storeSlug}, ${sql.json(next as never)})
    on conflict (store_slug) do update set data = excluded.data, updated_at = now()`;
  return next;
}
