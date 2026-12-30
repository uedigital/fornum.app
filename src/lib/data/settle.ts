// Acerto do motoboy: ele entrega o dinheiro que recebeu nas entregas (que o caixa já
// conta como venda) e a loja paga o que ele tem a receber, como saída do caixa aberto.
// Tudo numa transação, com quem fez e quando. Só no servidor.

import { closeCourier } from "@/lib/courier";
import { ready } from "@/lib/db";
import { money } from "@/lib/money";
import { currentSession } from "./cash";
import { listCouriers, type Settlement } from "./couriers";
import { getFlags } from "./flags";

export async function settleCourier(storeSlug: string, courierId: string, by: string): Promise<{ erro?: string; settlement?: Settlement }> {
  const sql = await ready();
  if (!sql) return { erro: "O acerto precisa do banco." };
  const courier = (await listCouriers(storeSlug)).find((c) => c.id === courierId && !c.example);
  if (!courier) return { erro: "Motoboy não encontrado." };
  const open = await currentSession(storeSlug);
  if (!open) return { erro: "Abra o caixa antes de acertar: o pagamento do motoboy sai do caixa." };
  const { courierRule } = await getFlags(storeSlug);

  return sql.begin(async (tx) => {
    const rows = await tx<{ code: string; payout: number; total_cents: number; cash: boolean }[]>`
      select code, coalesce(courier_payout_cents, 0)::int as payout, coalesce((external->'payment'->>'pendingCents')::int, total_cents) as total_cents,
        (payment_method = 'dinheiro' and payment_status = 'na_entrega') as cash
      from orders
      where store_slug = ${storeSlug} and courier_id = ${courierId} and status = 'finalizado' and settlement_id is null
        and delivered_at > now() - interval '3 days'
      for update`;
    if (rows.length === 0) return { erro: `${courier.name} não tem entregas para acertar.` };
    const cashCents = rows.filter((r) => r.cash).reduce((t, r) => t + r.total_cents, 0);
    const calc = closeCourier(courierRule, courier, {
      courierId,
      deliveries: rows.map((r) => ({ orderCode: r.code, payoutCents: r.payout })),
      cashReceivedCents: cashCents,
      settled: false,
    });
    const codes = rows.map((r) => r.code);
    const [s] = await tx<{ id: string; settled_at: Date }[]>`
      insert into courier_settlements (store_slug, courier_id, courier_name, order_codes, daily_cents, payouts_cents, due_cents, cash_cents, settled_by)
      values (${storeSlug}, ${courierId}, ${courier.name}, ${codes}, ${calc.dailyCents}, ${calc.payoutsCents}, ${calc.dueCents}, ${cashCents}, ${by})
      returning id::text as id, settled_at`;
    await tx`update orders set settlement_id = ${s.id}::bigint where store_slug = ${storeSlug} and code = any(${codes})`;
    if (calc.dueCents > 0) {
      const desc = `Acerto de ${courier.name}: ${codes.length} ${codes.length === 1 ? "entrega" : "entregas"}${cashCents ? `, entregou ${money(cashCents)} recebidos em dinheiro` : ""}`;
      await tx`insert into cash_entries (store_slug, session_id, kind, reason, description, method, amount_cents, created_by)
        values (${storeSlug}, ${open.id}::bigint, 'saida', 'Pagamento de motoboy', ${desc.slice(0, 140)}, 'dinheiro', ${calc.dueCents}, ${by})`;
    }
    return {
      settlement: { id: s.id, courierName: courier.name, orderCodes: codes, dueCents: calc.dueCents, cashCents, settledBy: by, settledAt: s.settled_at.toISOString() },
    };
  });
}
