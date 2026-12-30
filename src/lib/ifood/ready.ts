// Aviso de pronto ao iFood (readyToPickup) e o "pronto automático". Só no servidor.
// external.ready reserva o envio: quadro, cozinha e polling nunca avisam o mesmo pedido em dobro.

import { ready } from "@/lib/db";
import { setOrderStatus } from "@/lib/data/orders";
import type { IfoodInfo, IfoodReady, OrderStatus } from "@/lib/types";
import { orderAction } from "./client";
import { autoReadyAt, WAIT_MS } from "./info";

/** A primeira chamada mais 5 novas tentativas, uma por ciclo do polling. */
const MAX_TRIES = 6;
/** Envio reservado há mais que isso: o servidor caiu no meio, outro pode assumir. */
export const STALE_MS = 60_000;

export const claim = (tries = 0): IfoodReady => ({ at: Date.now(), sending: true, tries, failed: false });

/** Avisa o iFood de um envio já reservado e anota o resultado no pedido. */
export async function sendReady(store: string, code: string, externalId: string, r: IfoodReady): Promise<boolean> {
  let ok = true;
  try {
    await orderAction(externalId, "readyToPickup");
  } catch (e) {
    ok = false;
    console.error("[ifood] pronto", code, e);
  }
  const sql = (await ready())!;
  const done: IfoodReady = { at: Date.now(), sending: false, tries: r.tries + 1, failed: !ok };
  await sql`update orders set external = external || ${sql.json({ ready: done } as never)}, updated_at = now() where store_slug = ${store} and code = ${code}`;
  return ok;
}

interface Row {
  store_slug: string; code: string; external_id: string; external: IfoodInfo; status: OrderStatus;
  status_log: { status: string; at: string }[]; scheduled_for: Date | null; ready_min: number; now: Date;
}

/** Um ciclo: tenta de novo os avisos que falharam e marca pronto o que passou do prazo. */
export async function autoReady() {
  const sql = await ready();
  if (!sql) return;
  const rows = await sql<Row[]>`
    select o.store_slug, o.code, o.external_id, o.external, o.status, o.status_log, o.scheduled_for, s.ready_min, now() as now
    from orders o join ifood_stores s on s.store_slug = o.store_slug
    where o.origin = 'ifood' and o.status in ('preparo', 'pronto')
      and (o.created_at > now() - interval '18 hours' or o.scheduled_for > now() - interval '6 hours')`;
  for (const o of rows) {
    try {
      const r = o.external.ready;
      if (o.status === "pronto") {
        if (!r || r.tries >= MAX_TRIES || !(r.failed || (r.sending && r.at < Date.now() - STALE_MS))) continue;
        const next = { ...claim(r.tries), failed: r.failed };
        // só quem trocar o valor antigo tenta de novo
        const got = await sql`
          update orders set external = external || ${sql.json({ ready: next } as never)}, updated_at = now()
          where store_slug = ${o.store_slug} and code = ${o.code} and status = 'pronto' and external->'ready' = ${sql.json(r as never)}
          returning 1`;
        if (got.length) await sendReady(o.store_slug, o.code, o.external_id, next);
        continue;
      }
      // envio reservado que ficou para trás (servidor caiu) não segura o automático
      const stale = !!r?.sending && r.at < Date.now() - STALE_MS;
      const due = autoReadyAt(o.status_log, o.scheduled_for, stale ? { ...o.external, ready: null } : o.external, o.ready_min);
      if (!due || due > o.now) continue;
      const mine = claim();
      // troca condicional: cozinha, quadro ou outro ciclo que chegaram antes vencem
      const won = await setOrderStatus(o.store_slug, o.code, "pronto", null, {
        from: "preparo",
        by: "automático",
        patch: { ready: mine },
        guard: sql`and (external->>'ready' is null or (external->'ready'->>'sending' = 'true' and (external->'ready'->>'at')::bigint < ${Date.now() - STALE_MS}))
          and (coalesce(external->'waiting'->>'action', '') <> 'cancel' or (external->'waiting'->>'at')::bigint < ${Date.now() - WAIT_MS})`,
      });
      if (won) await sendReady(o.store_slug, o.code, o.external_id, mine);
    } catch (e) {
      console.error("[ifood] pronto automático", o.code, e);
    }
  }
}
