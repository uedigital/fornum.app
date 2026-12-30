// Leituras simples dos pedidos do iFood usadas pelo resto do Fornum. Só no servidor.

import { ready } from "@/lib/db";
import type { IfoodInfo } from "@/lib/types";

/** Depois disso sem o evento, os botões voltam (a loja pode mandar de novo). */
export const WAIT_MS = 90_000;

export const liveIfood = (x: IfoodInfo): IfoodInfo => (x.waiting && Date.now() - x.waiting.at > WAIT_MS ? { ...x, waiting: null } : x);

/** Pedido agendado sem hora de preparo informada: começa a contar 40 min antes do horário. */
const SCHEDULED_LEAD_MS = 40 * 60_000;

/**
 * Quando o pedido em preparo vira pronto sozinho: N minutos depois do aceite (entrada 'preparo' do status_log).
 * Agendado aceito cedo só começa a contar na hora do preparo, para não chamar o entregador horas antes.
 * null = não há automático (já marcaram pronto, ou o cancelamento está a caminho).
 */
export function autoReadyAt(log: { status: string; at: string }[], scheduledFor: Date | null, info: IfoodInfo, minutes: number): Date | null {
  const accepted = log.findLast((s) => s.status === "preparo");
  if (!accepted || info.ready || liveIfood(info).waiting?.action === "cancel") return null;
  const prep = info.prepStartAt ? Date.parse(info.prepStartAt) : scheduledFor ? scheduledFor.getTime() - SCHEDULED_LEAD_MS : 0;
  return new Date(Math.max(Date.parse(accepted.at), prep) + minutes * 60_000);
}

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
