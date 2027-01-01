// Ações do quadro e da cozinha num pedido do iFood. Só no servidor.
// A resposta do iFood (202) só marca "aguardando": o estado muda quando o evento chega.
// As exceções são "entregue" e "finalizar", que o iFood não tem: só tiram o pedido do quadro da loja.

import { ready } from "@/lib/db";
import { listCouriers } from "@/lib/data/couriers";
import { setOrderStatus } from "@/lib/data/orders";
import type { IfoodInfo, OrderStatus } from "@/lib/types";
import { cancellationReasons, orderAction, requestCancellation, type CancelReason } from "./client";
import { markWaiting } from "./events";
import { liveIfood, stuckOnDelivery } from "./info";
import { claim, sendReady, STALE_MS } from "./ready";

export type BoardAction = "aceitar" | "pronto" | "despachar" | "entregue" | "finalizar" | "motivos" | "cancelar" | "aceitarCancelamento" | "recusarCancelamento";
export const TARGET: Record<BoardAction, OrderStatus> = { aceitar: "preparo", pronto: "pronto", despachar: "entrega", entregue: "finalizado", finalizar: "finalizado", motivos: "cancelado", cancelar: "cancelado", aceitarCancelamento: "cancelado", recusarCancelamento: "cancelado" };

export class ActionError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

export async function ifoodBoardAction(storeSlug: string, code: string, action: BoardAction, extra: { motoboy?: string; cancelamento?: string; por?: string }): Promise<{ motivos?: CancelReason[]; naoAvisado?: boolean }> {
  const sql = await ready();
  if (!sql) throw new ActionError("Sem banco de dados.", 503);
  const [o] = await sql<{ external_id: string; external: IfoodInfo; status: OrderStatus; type: "delivery" | "retirada"; status_log: { status: string; at: string }[] }[]>`
    select external_id, external, status, type, status_log from orders where store_slug = ${storeSlug} and code = ${code} and origin = 'ifood'`;
  if (!o) throw new ActionError("Pedido do iFood não encontrado.", 404);
  if (o.status === "cancelado" || o.status === "finalizado") throw new ActionError(`O pedido ${code} já saiu do quadro.`);
  const info = liveIfood(o.external);
  const id = o.external_id;

  if (action === "motivos") return { motivos: await cancellationReasons(id) };
  if (action === "aceitarCancelamento" || action === "recusarCancelamento") throw new ActionError("Responda no aviso de negociação, no alto do quadro.", 400);
  if (info.waiting) throw new ActionError("Aguardando o iFood responder à última ação. Tente de novo em instantes.");

  switch (action) {
    case "aceitar":
      if (o.status !== "analise") throw new ActionError("Esse pedido já foi aceito.");
      await orderAction(id, "confirm");
      await markWaiting(storeSlug, code, "confirm");
      break;
    case "pronto": {
      if (o.status !== "preparo") throw new ActionError(o.status === "analise" ? "Aceite o pedido primeiro." : "Esse pedido já está pronto.");
      // reserva o envio antes de chamar: o pronto automático não avisa o mesmo pedido de novo
      const mine = claim();
      const got = await sql`
        update orders set external = external || ${sql.json({ ready: mine } as never)}
        where store_slug = ${storeSlug} and code = ${code} and status = 'preparo'
          and (external->>'ready' is null or external->'ready'->>'sending' = 'false' or (external->'ready'->>'at')::bigint < ${Date.now() - STALE_MS})
        returning 1`;
      if (!got.length) throw new ActionError("Esse pedido já está sendo marcado como pronto.");
      if (await sendReady(storeSlug, code, id, mine)) await markWaiting(storeSlug, code, "readyToPickup");
      else {
        // o iFood não recebeu: a cozinha segue, o polling tenta avisar de novo
        await setOrderStatus(storeSlug, code, "pronto", null, { from: "preparo" });
        return { naoAvisado: true };
      }
      break;
    }
    case "despachar": {
      if (o.type !== "delivery" || info.deliveredBy !== "MERCHANT") throw new ActionError("Quem entrega esse pedido é o iFood.");
      if (o.status !== "pronto") throw new ActionError("Marque o pedido como pronto antes de sair para entrega.");
      // sem motoboy também pode: a loja entrega por fora e o pedido fica fora do acerto
      const c = extra.motoboy ? (await listCouriers(storeSlug)).find((x) => x.id === extra.motoboy && !x.example) : null;
      if (extra.motoboy && !c) throw new ActionError("Escolha um motoboy cadastrado da equipe.", 400);
      // grava o motoboy antes: o evento de saída pode chegar logo em seguida
      await sql`update orders set external = external || ${sql.json({ courierId: c?.id ?? null } as never)} where store_slug = ${storeSlug} and code = ${code}`;
      // o iFood ainda não sabe do pronto: avisa antes da saída (se falhar, a saída segue)
      if (info.ready?.failed) await sendReady(storeSlug, code, id, claim(info.ready.tries));
      await orderAction(id, "dispatch");
      await markWaiting(storeSlug, code, "dispatch");
      break;
    }
    case "entregue":
      if (info.deliveredBy === "IFOOD") throw new ActionError("Quem conclui essa entrega é o iFood.");
      if (!(o.status === "entrega" || (o.status === "pronto" && o.type === "retirada"))) throw new ActionError("Esse pedido ainda não saiu.");
      await setOrderStatus(storeSlug, code, "finalizado");
      await sql`update orders set delivered_at = coalesce(delivered_at, now()), delivery_proof = coalesce(delivery_proof, 'pedido iFood')
        where store_slug = ${storeSlug} and code = ${code} and courier_id is not null`;
      break;
    case "finalizar":
      // reserva para o CON que não chega: muda só no Fornum, sem chamada ao iFood
      if (!stuckOnDelivery(o.status, o.status_log, info)) throw new ActionError("Só dá para finalizar entrega do iFood que está em Em entrega há mais de 60 minutos.");
      if (!(await setOrderStatus(storeSlug, code, "finalizado", null, { from: "entrega", by: extra.por }))) throw new ActionError(`O pedido ${code} já saiu do quadro.`);
      break;
    case "cancelar": {
      const reason = (await cancellationReasons(id)).find((r) => r.code === extra.cancelamento);
      if (!reason) throw new ActionError("Escolha um dos motivos que o iFood oferece.", 400);
      await requestCancellation(id, reason);
      await markWaiting(storeSlug, code, "cancel");
      break;
    }
  }
  return {};
}
