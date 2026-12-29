// Se a loja está aberta agora e quais horários ainda cabem pedido. Só no servidor.

import { ready } from "@/lib/db";
import { currentPeriod, nextOpening, SLOT_MIN, slotsOf, type Scheduling, type StoreHours } from "@/lib/hours";
import { getFlags } from "./flags";

export interface Slot {
  at: number;
  /** quantos pedidos ainda cabem neste intervalo */
  left: number;
}

export interface StoreClock {
  /** sem horário definido, a loja conta como sempre aberta */
  configured: boolean;
  open: boolean;
  /** próxima abertura, quando fechada */
  next: { start: number; end: number } | null;
  scheduling: Scheduling;
  /** intervalos da próxima abertura, só com agendamento ligado e a loja fechada */
  slots: Slot[];
  hours: StoreHours | null;
}

async function taken(storeSlug: string, from: number, to: number, exceptCode?: string): Promise<Map<number, number>> {
  const sql = await ready();
  const out = new Map<number, number>();
  if (!sql) return out;
  const rows = await sql<{ at: Date; n: number }[]>`
    select scheduled_for as at, count(*)::int as n from orders
    where store_slug = ${storeSlug} and scheduled_for >= ${new Date(from)} and scheduled_for < ${new Date(to)}
      and code <> ${exceptCode ?? ''} and status <> 'cancelado' and payment_status in ('aprovado', 'na_entrega', 'aguardando')
      and (payment_status <> 'aguardando' or created_at > now() - interval '35 minutes')
    group by 1`;
  for (const r of rows) out.set(r.at.getTime(), r.n);
  return out;
}

export async function storeClock(storeSlug: string, at?: number, exceptCode?: string, staff = false): Promise<StoreClock> {
  const { hours, scheduling } = await getFlags(storeSlug);
  const now = at ?? Date.now();
  const cur = currentPeriod(hours, now);
  if (cur === "sempre") return { configured: false, open: true, next: null, scheduling, slots: [], hours };
  if (cur) return { configured: true, open: true, next: null, scheduling, slots: [], hours };
  const next = nextOpening(hours, now);
  let slots: Slot[] = [];
  // a loja (telefone e balcão) sempre pode pôr na fila da próxima abertura, com ou sem agendamento ligado
  if (next && (scheduling.enabled || staff)) {
    const used = await taken(storeSlug, next.start, next.end, exceptCode);
    slots = slotsOf(next).map((at) => ({ at, left: Math.max(0, scheduling.perSlot - (used.get(at) ?? 0)) }));
  }
  return { configured: true, open: false, next, scheduling, slots, hours };
}

/**
 * Confere quando o pedido vai ser feito. Loja aberta: agora. Loja fechada: só com
 * agendamento ligado, na abertura ou num intervalo que ainda tenha vaga.
 * Devolve a hora agendada (null = agora) ou a mensagem para o cliente.
 */
export async function checkWhen(storeSlug: string, when: unknown, code: string, staff = false): Promise<{ scheduledFor: Date | null } | string> {
  const c = await storeClock(storeSlug, undefined, code, staff);
  if (c.open) return { scheduledFor: null };
  if (!c.next) return "A loja está fechada e ainda não tem horário de abertura.";
  if (!c.scheduling.enabled && !staff) return "A loja está fechada agora. Volte no horário de funcionamento.";
  const at = when === "abertura" ? c.next.start : typeof when === "number" ? when : NaN;
  if (Number.isNaN(at)) return "A loja está fechada: escolha se o pedido entra na abertura ou num horário agendado.";
  const slot = c.slots.find((s) => s.at === at);
  if (!slot) return "Esse horário não está mais disponível. Escolha outro.";
  // o atendente pode passar do limite do intervalo (ele combinou com o cliente); o cardápio, não
  if (slot.left <= 0 && !staff) return `O horário das ${new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })} lotou. Escolha outro.`;
  return { scheduledFor: new Date(at) };
}
