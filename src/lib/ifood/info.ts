// Leituras simples dos pedidos do iFood usadas pelo resto do Fornum. Só no servidor.

import { ready } from "@/lib/db";
import type { IfoodInfo } from "@/lib/types";

/** Depois disso sem o evento, os botões voltam (a loja pode mandar de novo). */
export const WAIT_MS = 90_000;

export const liveIfood = (x: IfoodInfo): IfoodInfo => (x.waiting && Date.now() - x.waiting.at > WAIT_MS ? { ...x, waiting: null } : x);

export async function isIfoodOrder(storeSlug: string, code: string): Promise<boolean> {
  const sql = await ready();
  if (!sql) return false;
  const [r] = await sql`select 1 from orders where store_slug = ${storeSlug} and code = ${code} and origin = 'ifood'`;
  return !!r;
}

export interface ClosedIfood { code: string; status: "cancelado" | "finalizado"; reason: string | null }

/** Pedidos do iFood que saíram do quadro há pouco, para avisar por quê. */
export async function closedIfood(storeSlug: string): Promise<ClosedIfood[]> {
  const sql = await ready();
  if (!sql) return [];
  return sql<ClosedIfood[]>`
    select code, status, external->>'cancelReason' as reason from orders
    where store_slug = ${storeSlug} and origin = 'ifood' and status in ('cancelado', 'finalizado') and updated_at > now() - interval '18 hours'`;
}
