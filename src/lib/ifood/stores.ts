// Vínculo da loja do Fornum com a loja no iFood (merchantId). Só no servidor.

import { ready } from "@/lib/db";
import { ifoodOn, listMerchants, merchantStatus } from "./client";

export interface IfoodLink { merchantId: string; merchantName: string; autoAccept: boolean; readyMin: number; linkedBy: string | null; linkedAt: string }
export interface IfoodEventError { id: string; code: string; orderId: string | null; attempts: number; error: string; at: string }

export async function getIfoodLink(storeSlug: string): Promise<IfoodLink | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{ merchant_id: string; merchant_name: string; auto_accept: boolean; ready_min: number; linked_by: string | null; linked_at: Date }[]>`
    select * from ifood_stores where store_slug = ${storeSlug}`;
  return r ? { merchantId: r.merchant_id, merchantName: r.merchant_name, autoAccept: r.auto_accept, readyMin: r.ready_min, linkedBy: r.linked_by, linkedAt: r.linked_at.toISOString() } : null;
}

/** Confere no iFood se o app tem acesso à loja e grava o vínculo. Devolve a mensagem de erro ou null. */
export async function linkIfood(storeSlug: string, merchantId: string, by: string | null): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "O vínculo precisa do banco de dados.";
  if (!ifoodOn()) return "As credenciais do app do iFood ainda não foram configuradas.";
  const found = (await listMerchants()).find((m) => m.id.toLowerCase() === merchantId.toLowerCase());
  if (!found) return "O app do Fornum ainda não tem acesso a essa loja. Volte ao passo 1: no Portal do Parceiro do iFood, entre com o login de Gestor e autorize o app. Depois tente de novo e confira o ID digitado.";
  // a loja de teste do iFood só entra no Fornum de teste: os pedidos dela cairiam no quadro e no caixa da loja de verdade
  if (/^teste\b/i.test(found.name.trim()) && process.env.VERCEL_ENV && process.env.FORNUM_TESTE !== "1") return "Essa é a loja de teste do iFood. Ela só pode ser vinculada no Fornum de teste, para os pedidos não caírem no quadro da loja de verdade.";
  const [other] = await sql`select 1 from ifood_stores where merchant_id = ${found.id} and store_slug <> ${storeSlug}`;
  if (other) return "Essa loja do iFood já está vinculada a outra loja do Fornum.";
  await sql`
    insert into ifood_stores (store_slug, merchant_id, merchant_name, linked_by) values (${storeSlug}, ${found.id}, ${found.name}, ${by})
    on conflict (store_slug) do update set merchant_id = excluded.merchant_id, merchant_name = excluded.merchant_name, linked_by = excluded.linked_by, linked_at = now()`;
  return null;
}

export async function unlinkIfood(storeSlug: string) {
  const sql = await ready();
  if (sql) await sql`delete from ifood_stores where store_slug = ${storeSlug}`;
}

export async function setAutoAccept(storeSlug: string, on: boolean) {
  const sql = await ready();
  if (sql) await sql`update ifood_stores set auto_accept = ${on} where store_slug = ${storeSlug}`;
}

export async function setReadyMin(storeSlug: string, minutes: number) {
  const sql = await ready();
  if (sql) await sql`update ifood_stores set ready_min = ${minutes} where store_slug = ${storeSlug}`;
}

export async function ifoodStatus(merchantId: string): Promise<{ ok: boolean; text: string } | null> {
  if (!ifoodOn()) return null;
  return merchantStatus(merchantId).catch((e: unknown) => ({ ok: false, text: e instanceof Error ? e.message : "Não deu para consultar o iFood." }));
}

export async function ifoodErrors(storeSlug: string): Promise<IfoodEventError[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ id: string; code: string; order_id: string | null; attempts: number; error: string; received_at: Date }[]>`
    select e.id, e.code, e.order_id, e.attempts, e.error, e.received_at from ifood_events e
    join ifood_stores s on s.merchant_id = e.merchant_id and s.store_slug = ${storeSlug}
    where e.error is not null and e.processed_at is null order by e.received_at desc limit 10`;
  return rows.map((r) => ({ id: r.id, code: r.code, orderId: r.order_id, attempts: r.attempts, error: r.error, at: r.received_at.toISOString() }));
}

/** Zera as tentativas dos eventos que falharam, para processar de novo. */
export async function retryIfoodErrors(storeSlug: string) {
  const sql = await ready();
  if (!sql) return;
  await sql`
    update ifood_events set attempts = 0, claimed_until = null
    where processed_at is null and error is not null and merchant_id in (select merchant_id from ifood_stores where store_slug = ${storeSlug})`;
}

/** Presença (KEEPALIVE): das lojas que o iFood perguntou, as vinculadas ao Fornum. Sem lista na pergunta, todas as vinculadas. */
export async function onlineMerchants(probes: unknown[]): Promise<string[]> {
  const sql = await ready();
  if (!sql) throw new Error("sem_banco");
  const linked = (await sql<{ merchant_id: string }[]>`select merchant_id from ifood_stores`).map((r) => r.merchant_id);
  // o formato da pergunta não está na documentação pública: conferir no primeiro KEEPALIVE de verdade
  const lists = probes.map((p) => (p as { merchantIds?: unknown }).merchantIds).filter((x) => Array.isArray(x));
  if (!lists.length) return linked;
  const asked = new Set(lists.flat().map((id) => String(id).toLowerCase()));
  return linked.filter((id) => asked.has(id.toLowerCase()));
}
