// Comandas das mesas. Cada rodada é um pedido comum (orders, com tab_id), que a cozinha e o gestor já mostram.
// Toda mudança trava a linha da comanda: dois garçons não se atropelam e a conta não é cobrada duas vezes. Só no servidor.

import type postgres from "postgres";
import { ready } from "@/lib/db";
import type { MenuDoc, MenuPick } from "@/lib/menu-price";
import { money } from "@/lib/money";
import type { DiningSettings, OrderItem, TableSession } from "@/lib/types";
import { checkLine, newStaffCode, setOrderStatus } from "./orders";

/** Erro que a tela mostra como está. */
export class TabError extends Error {}

export const PAY = {
  "maquininha-credito": { label: "maquininha, crédito", cash: "cartao", order: "maquininha" },
  "maquininha-debito": { label: "maquininha, débito", cash: "cartao", order: "maquininha" },
  pix: { label: "Pix", cash: "pix", order: "pix" },
  dinheiro: { label: "dinheiro", cash: "dinheiro", order: "dinheiro" },
} as const;

const hhmm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

async function database() {
  const sql = await ready();
  if (!sql) throw new TabError("As mesas precisam do banco de dados.");
  return sql;
}

export async function listTabs(storeSlug: string): Promise<TableSession[]> {
  const sql = await database();
  const tabs = await sql<{ id: string; table_number: number; guests: number; opened_at: Date; bill_requested_at: Date | null }[]>`
    select id::text as id, table_number, guests, opened_at, bill_requested_at from table_tabs
    where store_slug = ${storeSlug} and status = 'aberta' order by table_number`;
  if (!tabs.length) return [];
  const rounds = await sql<{ tab_id: string; code: string; items: OrderItem[]; status: string; created_at: Date }[]>`
    select tab_id::text as tab_id, code, items, status, created_at from orders
    where store_slug = ${storeSlug} and tab_id = any(${tabs.map((t) => t.id)}::bigint[]) and status <> 'cancelado'
    order by created_at`;
  return tabs.map((t) => ({
    id: t.id,
    table: t.table_number,
    guests: t.guests,
    openedAt: hhmm(t.opened_at),
    billRequested: !!t.bill_requested_at,
    rounds: rounds
      .filter((r) => r.tab_id === t.id)
      .map((r) => ({
        orderCode: r.code,
        items: r.items,
        status: r.status === "analise" || r.status === "preparo" ? "cozinha" : r.status === "pronto" ? "pronto" : "servido",
        at: hhmm(r.created_at),
      })),
  }));
}

export async function openTab(storeSlug: string, table: number, guests: number, by: string) {
  const sql = await database();
  const r = await sql`insert into table_tabs (store_slug, table_number, guests, opened_by) values (${storeSlug}, ${table}, ${guests}, ${by})
    on conflict (store_slug, table_number) where status = 'aberta' do nothing`;
  if (!r.count) throw new TabError(`A mesa ${table} já foi aberta em outro aparelho.`);
}

/** Trava a comanda até o fim da transação. Só passa se ainda está aberta. */
async function lockOpen(tx: postgres.TransactionSql, storeSlug: string, tabId: string) {
  const [t] = await tx<{ id: string; table_number: number; status: string }[]>`
    select id::text as id, table_number, status from table_tabs where store_slug = ${storeSlug} and id = ${tabId}::bigint for update`;
  if (!t || t.status !== "aberta") throw new TabError("Essa comanda já foi encerrada em outro aparelho.");
  return t;
}

export interface RoundInput { pick: MenuPick; qty: number; unitCents: number; note?: string }

/**
 * Lança uma rodada: vira um pedido Em preparo. Sabores, borda, adicionais e preço passam pela mesma conferência dos outros pedidos.
 * `key` identifica o envio: repetir o mesmo (rede ruim, toque duplo) não duplica.
 */
export async function addRound(storeSlug: string, tabId: string, key: string, input: RoundInput[], menu: MenuDoc, by: string): Promise<{ code: string; table: number }> {
  const items = input.map((l) => {
    // a observação vai à parte, para a cozinha destacar
    const pick = l?.pick?.kind === "item" ? { ...l.pick, note: "" } : l?.pick;
    const p = checkLine(menu, l && { ...l, pick }, "rodada");
    if (typeof p === "string") throw new TabError(p);
    const note = typeof l.note === "string" ? l.note.trim().slice(0, 140) : "";
    const drink = menu.products.find((x) => x.id === pick.productId)?.categoryId === "bebidas";
    return { qty: l.qty, name: p.name, unitCents: p.unitCents, drink, pick, ...(p.detail ? { detail: p.detail } : {}), ...(p.parts ? { parts: p.parts } : {}), ...(note ? { note } : {}) };
  });
  const sql = await database();
  const fresh = await newStaffCode(storeSlug, "M");
  const external = `${storeSlug}:${tabId}:${key}`;
  return sql.begin(async (tx) => {
    const tab = await lockOpen(tx, storeSlug, tabId);
    const [same] = await tx<{ code: string }[]>`select code from orders where origin = 'mesa' and external_id = ${external}`;
    if (same) return { code: same.code, table: tab.table_number };
    const total = items.reduce((t, i) => t + i.qty * i.unitCents, 0);
    // clock_timestamp: rodadas em fila saem na ordem em que entraram
    await tx`insert into orders (store_slug, code, customer_name, customer_phone, type, items, total_cents, payment_method, payment_status,
        status, promised_min, origin, external_id, tab_id, table_number, status_log, created_at)
      values (${storeSlug}, ${fresh}, ${`Mesa ${tab.table_number}`}, '', 'mesa', ${tx.json(items as never)}, ${total}, 'maquininha', 'na_entrega',
        'preparo', 25, 'mesa', ${external}, ${tabId}::bigint, ${tab.table_number},
        jsonb_build_array(jsonb_build_object('status', 'preparo', 'at', now(), 'by', ${by}::text)), clock_timestamp())`;
    await tx`update table_tabs set bill_requested_at = null where id = ${tabId}::bigint`;
    return { code: fresh, table: tab.table_number };
  });
}

export async function serveRound(storeSlug: string, tabId: string, code: string, by: string) {
  const sql = await database();
  const [o] = await sql<{ status: string }[]>`select status from orders where store_slug = ${storeSlug} and code = ${code} and tab_id = ${tabId}::bigint`;
  if (!o || o.status === "cancelado") throw new TabError("Essa rodada não está mais na comanda.");
  await setOrderStatus(storeSlug, code, "finalizado", null, undefined, by);
}

export async function askBill(storeSlug: string, tabId: string) {
  const sql = await database();
  await sql`update table_tabs set bill_requested_at = coalesce(bill_requested_at, now()) where store_slug = ${storeSlug} and id = ${tabId}::bigint and status = 'aberta'`;
}

const subtotalOf = async (tx: postgres.TransactionSql, tabId: string) => {
  const [r] = await tx<{ c: number }[]>`select coalesce(sum(total_cents), 0)::int as c from orders where tab_id = ${tabId}::bigint and status <> 'cancelado'`;
  return r.c;
};

/**
 * Fecha a conta: soma as rodadas, aplica o serviço, lança o recebimento no caixa (com quem recebeu) e libera a mesa.
 * `seenTotal` é o valor que estava na tela: se entrou rodada nesse meio tempo, não cobra o valor velho.
 */
export async function closeTab(storeSlug: string, tabId: string, pay: keyof typeof PAY, service: boolean, seenTotal: number, settings: DiningSettings, by: string) {
  const sql = await database();
  return sql.begin(async (tx) => {
    const tab = await lockOpen(tx, storeSlug, tabId);
    const subtotal = await subtotalOf(tx, tabId);
    const fee = service && settings.serviceFeeOn ? Math.round((subtotal * settings.serviceFeePct) / 100) : 0;
    const total = subtotal + fee;
    if (total !== seenTotal) throw new TabError(`A conta da mesa ${tab.table_number} mudou para ${money(total)}. Confira e feche de novo.`);
    if (total > 0) {
      const [cash] = await tx<{ id: string }[]>`select id::text as id from cash_sessions where store_slug = ${storeSlug} and closed_at is null for update`;
      if (!cash) throw new TabError("Abra o caixa antes de fechar a conta: o recebimento da mesa entra nele.");
      const desc = `Mesa ${tab.table_number}, ${PAY[pay].label}${fee ? `, com serviço de ${money(fee)}` : ""}`;
      await tx`insert into cash_entries (store_slug, session_id, tab_id, kind, reason, description, method, amount_cents, created_by)
        values (${storeSlug}, ${cash.id}::bigint, ${tabId}::bigint, 'entrada', 'Conta de mesa', ${desc.slice(0, 140)}, ${PAY[pay].cash}, ${total}, ${by})`;
      await tx`update orders set payment_method = ${PAY[pay].order}, updated_at = now() where tab_id = ${tabId}::bigint and status <> 'cancelado'`;
    }
    await tx`update table_tabs set status = 'fechada', closed_at = now(), closed_by = ${by}, method = ${total > 0 ? pay : null},
      subtotal_cents = ${subtotal}, fee_cents = ${fee}, total_cents = ${total} where id = ${tabId}::bigint`;
    return { table: tab.table_number, total };
  });
}

/** Cancela a comanda (mesa aberta por engano, cliente desistiu): nada é cobrado e as rodadas saem da cozinha. */
export async function cancelTab(storeSlug: string, tabId: string, seenTotal: number, by: string) {
  const sql = await database();
  return sql.begin(async (tx) => {
    const tab = await lockOpen(tx, storeSlug, tabId);
    const subtotal = await subtotalOf(tx, tabId);
    if (subtotal !== seenTotal) throw new TabError(`A comanda da mesa ${tab.table_number} mudou. Confira antes de cancelar.`);
    await tx`update orders set status = 'cancelado', updated_at = now(),
        status_log = status_log || jsonb_build_array(jsonb_build_object('status', 'cancelado', 'at', now(), 'by', ${by}::text))
      where tab_id = ${tabId}::bigint and status <> 'cancelado'`;
    await tx`update table_tabs set status = 'cancelada', closed_at = now(), closed_by = ${by}, subtotal_cents = ${subtotal} where id = ${tabId}::bigint`;
    return { table: tab.table_number, subtotal };
  });
}
