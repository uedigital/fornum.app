// Leituras simples dos pedidos do iFood usadas pelo resto do Fornum. Só no servidor.

import { ready } from "@/lib/db";
import { isMarketOrigin, type MarketApp, type OdAppId } from "@/lib/delivery-apps/apps";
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

/** Sem o CON depois disso, a loja pode finalizar só no Fornum. */
const STUCK_MS = 60 * 60_000;

/** Entrega pela plataforma presa: a entrega própria já tem o "Marcar como entregue". Na 99Food vale também parado em Pronto. */
export function stuckOnDelivery(status: string, log: { status: string; at: string }[], info: IfoodInfo): boolean {
  if (info.deliveredBy === "MERCHANT" || (info.app && info.deliveredBy !== "IFOOD")) return false;
  if (status !== "entrega" && !(info.app && status === "pronto")) return false;
  const since = log.findLast((s) => s.status === status);
  return !!since && Date.now() - Date.parse(since.at) > STUCK_MS;
}

/** De qual app de delivery é o pedido (null = do próprio Fornum). */
export async function marketOf(storeSlug: string, code: string): Promise<MarketApp | null> {
  const sql = await ready();
  if (!sql) return null;
  const [r] = await sql<{ origin: string }[]>`select origin from orders where store_slug = ${storeSlug} and code = ${code}`;
  return r && isMarketOrigin(r.origin) ? r.origin : null;
}

export interface ClosedIfood { code: string; app?: OdAppId | null; status: "cancelado" | "finalizado"; reason: string | null; concluded: boolean }

/** Pedidos dos apps de delivery que saíram do quadro há pouco, para avisar por quê. */
export async function closedIfood(storeSlug: string): Promise<ClosedIfood[]> {
  const sql = await ready();
  if (!sql) return [];
  return sql<ClosedIfood[]>`
    select code, status, external->>'app' as app, external->>'cancelReason' as reason, coalesce(external->>'concluded' = 'true', false) as concluded from orders
    where store_slug = ${storeSlug} and origin in ('ifood', '99food') and status in ('cancelado', 'finalizado') and updated_at > now() - interval '18 hours'`;
}
