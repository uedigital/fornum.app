// Vínculo da loja do Fornum com a loja no app de delivery. Só no servidor.
// O AppShopId é sempre o endereço (slug) da loja: quem tem conta no Fornum não consegue apontar para a loja de outra.

import { ready } from "@/lib/db";
import type { OdAppId } from "./apps";
import { openDelivery, OdError } from "./client";
import { odOn } from "./config";

export interface OdLink { shopId: string; autoAccept: boolean; readyMin: number | null; linkedBy: string | null; linkedAt: string }
export interface OdEventError { id: string; type: string; orderId: string | null; attempts: number; error: string; at: string }

export async function getLink(app: OdAppId, storeSlug: string): Promise<OdLink | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{ shop_id: string; auto_accept: boolean; ready_min: number | null; linked_by: string | null; linked_at: Date }[]>`
    select * from od_stores where app = ${app} and store_slug = ${storeSlug}`;
  return r ? { shopId: r.shop_id, autoAccept: r.auto_accept, readyMin: r.ready_min, linkedBy: r.linked_by, linkedAt: r.linked_at.toISOString() } : null;
}

/** Só grava se a plataforma der o token desta loja (ou seja, a loja já foi autorizada lá). */
export async function linkStore(app: OdAppId, storeSlug: string, by: string | null): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "O vínculo precisa do banco de dados.";
  if (!odOn(app)) return "As credenciais do app ainda não foram configuradas.";
  try {
    await openDelivery(app, storeSlug).check();
  } catch (e) {
    if (e instanceof OdError && [400, 401, 403].includes(e.status)) return `${e.message} Confira se a loja foi autorizada com o AppShopId "${storeSlug}".`;
    throw e;
  }
  await sql`
    insert into od_stores (app, store_slug, shop_id, linked_by) values (${app}, ${storeSlug}, ${storeSlug}, ${by})
    on conflict (app, store_slug) do update set linked_by = excluded.linked_by, linked_at = now()`;
  return null;
}

export async function unlinkStore(app: OdAppId, storeSlug: string) {
  const sql = await ready();
  if (sql) await sql`delete from od_stores where app = ${app} and store_slug = ${storeSlug}`;
}

export async function setAutoAccept(app: OdAppId, storeSlug: string, on: boolean) {
  const sql = await ready();
  if (sql) await sql`update od_stores set auto_accept = ${on} where app = ${app} and store_slug = ${storeSlug}`;
}

/** null = pronto automático desligado. */
export async function setReadyMin(app: OdAppId, storeSlug: string, minutes: number | null) {
  const sql = await ready();
  if (sql) await sql`update od_stores set ready_min = ${minutes} where app = ${app} and store_slug = ${storeSlug}`;
}

export async function eventErrors(app: OdAppId, storeSlug: string): Promise<OdEventError[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ id: string; type: string; order_id: string | null; attempts: number; error: string; received_at: Date }[]>`
    select id, type, order_id, attempts, error, received_at from od_events
    where app = ${app} and store_slug = ${storeSlug} and error is not null and processed_at is null order by received_at desc limit 10`;
  return rows.map((r) => ({ id: r.id, type: r.type, orderId: r.order_id, attempts: r.attempts, error: r.error, at: r.received_at.toISOString() }));
}

export async function retryErrors(app: OdAppId, storeSlug: string) {
  const sql = await ready();
  if (sql) await sql`update od_events set attempts = 0, claimed_until = null where app = ${app} and store_slug = ${storeSlug} and processed_at is null and error is not null`;
}
