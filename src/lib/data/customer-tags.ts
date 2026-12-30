// Etiquetas dos clientes da loja. Só no servidor.

import { ready } from "@/lib/db";

export async function listTags(store: string): Promise<string[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ tag: string }[]>`select distinct unnest(tags) as tag from customers where store_slug = ${store}`;
  return rows.map((r) => r.tag).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Põe ou tira uma etiqueta dos clientes escolhidos e registra quem fez. Devolve quantos mudaram. */
export async function tagCustomers(store: string, ids: string[], tag: string, remove: boolean, by: string | null): Promise<number | null> {
  const sql = await ready();
  if (!sql) return null;
  return sql.begin(async (tx) => {
    const picked = tx`store_slug = ${store} and id in (select value::uuid from jsonb_array_elements_text(${tx.json(ids)}::jsonb))`;
    const r = remove
      ? await tx`update customers set tags = array_remove(tags, ${tag}) where ${picked} and ${tag} = any(tags)`
      : await tx`update customers set tags = array_append(tags, ${tag}) where ${picked} and not (${tag} = any(tags))`;
    if (r.count)
      await tx`insert into customer_tag_log (store_slug, created_by, tag, removed, total) values (${store}, ${by}, ${tag}, ${remove}, ${r.count})`;
    return r.count;
  });
}
