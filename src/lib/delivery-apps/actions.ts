// Ações do quadro, da cozinha e do motoboy num pedido vindo do Open Delivery. Só no servidor.
// Aceitar, pronto e saída valem com o 202 da plataforma. O cancelamento só vale quando o evento chega.

import { ready } from "@/lib/db";
import { listCouriers } from "@/lib/data/couriers";
import { setOrderStatus } from "@/lib/data/orders";
import { ActionError, type BoardAction } from "@/lib/ifood/actions";
import { liveIfood, stuckOnDelivery } from "@/lib/ifood/info";
import type { IfoodInfo, OrderStatus } from "@/lib/types";
import { APP_NAME, OD_CANCEL_REASONS, type OdAppId } from "./apps";
import { openDelivery } from "./client";
import { confirmOrder, markDelivered, patchInfo } from "./events";

interface Row { external_id: string; external: IfoodInfo; status: OrderStatus; type: "delivery" | "retirada"; courier_id: string | null; status_log: { status: string; at: string }[]; shop_id: string | null }

async function load(app: OdAppId, storeSlug: string, code: string) {
  const sql = await ready();
  if (!sql) throw new ActionError("Sem banco de dados.", 503);
  const [o] = await sql<Row[]>`
    select o.external_id, o.external, o.status, o.type, o.courier_id, o.status_log, s.shop_id from orders o
    left join od_stores s on s.store_slug = o.store_slug and s.app = o.origin
    where o.store_slug = ${storeSlug} and o.code = ${code} and o.origin = ${app}`;
  if (!o) throw new ActionError(`Pedido da ${APP_NAME[app]} não encontrado.`, 404);
  return { o };
}

export async function odBoardAction(app: OdAppId, storeSlug: string, code: string, action: BoardAction, extra: { motoboy?: string; cancelamento?: string; por?: string }): Promise<{ motivos?: { code: string; description: string }[] }> {
  const { o } = await load(app, storeSlug, code);
  const name = APP_NAME[app];
  if (o.status === "cancelado" || o.status === "finalizado") throw new ActionError(`O pedido ${code} já saiu do quadro.`);
  const info = liveIfood(o.external);
  if (action === "motivos") return { motivos: OD_CANCEL_REASONS };
  if (action === "finalizar") {
    // reserva para o evento de conclusão que não chega: muda só no Fornum
    if (!stuckOnDelivery(o.status, o.status_log, info)) throw new ActionError(`Só dá para finalizar entrega da ${name} parada há mais de 60 minutos.`);
    if (!(await setOrderStatus(storeSlug, code, "finalizado", null, { from: o.status, by: extra.por }))) throw new ActionError(`O pedido ${code} já saiu do quadro.`);
    return {};
  }
  if (!o.shop_id) throw new ActionError(`A loja está desvinculada da ${name}. Vincule de novo em Integrações.`);
  if (info.waiting) throw new ActionError(`Aguardando a ${name} responder à última ação. Tente de novo em instantes.`);
  const api = openDelivery(app, o.shop_id);
  const id = o.external_id;

  switch (action) {
    case "aceitar":
      if (o.status !== "analise") throw new ActionError("Esse pedido já foi aceito.");
      await confirmOrder(app, o.shop_id, storeSlug, code);
      break;
    case "pronto":
      if (o.status !== "preparo") throw new ActionError(o.status === "analise" ? "Aceite o pedido primeiro." : "Esse pedido já está pronto.");
      await api.ready(id);
      await setOrderStatus(storeSlug, code, "pronto", null, { from: "preparo" });
      break;
    case "despachar": {
      if (o.type !== "delivery" || info.deliveredBy !== "MERCHANT") throw new ActionError(`Quem entrega esse pedido é a ${name}.`);
      if (o.status !== "pronto") throw new ActionError("Marque o pedido como pronto antes de sair para entrega.");
      // sem motoboy também pode: a loja entrega por fora e o pedido fica fora do acerto
      const c = extra.motoboy ? (await listCouriers(storeSlug)).find((x) => x.id === extra.motoboy && !x.example) : null;
      if (extra.motoboy && !c) throw new ActionError("Escolha um motoboy cadastrado da equipe.", 400);
      await api.dispatch(id);
      await patchInfo(storeSlug, code, { courierId: c?.id ?? null });
      await setOrderStatus(storeSlug, code, "entrega", c?.id);
      break;
    }
    case "entregue":
      if (info.deliveredBy === "IFOOD") throw new ActionError(`Quem conclui essa entrega é a ${name}.`);
      if (!(o.status === "entrega" || (o.status === "pronto" && o.type === "retirada"))) throw new ActionError("Esse pedido ainda não saiu.");
      await (o.type === "retirada" ? api.pickedUp(id) : api.delivered(id));
      await setOrderStatus(storeSlug, code, "finalizado");
      await markDelivered(app, storeSlug, code);
      break;
    case "cancelar": {
      const reason = OD_CANCEL_REASONS.find((r) => r.code === extra.cancelamento);
      if (!reason) throw new ActionError("Escolha um dos motivos da lista.", 400);
      // a 99Food só aceita cancelar pedido confirmado
      if (o.status === "analise") await confirmOrder(app, o.shop_id, storeSlug, code);
      await api.requestCancellation(id, reason.code, reason.description);
      await patchInfo(storeSlug, code, { waiting: { action: "cancel", at: Date.now() }, notice: null, cancelReason: reason.description });
      break;
    }
    case "aceitarCancelamento":
      if (!info.cancelRequest) throw new ActionError("Não há pedido de cancelamento esperando resposta.");
      await api.acceptCancellation(id);
      await patchInfo(storeSlug, code, { waiting: { action: "cancel", at: Date.now() }, cancelRequest: false, notice: null });
      break;
    case "recusarCancelamento": {
      if (!info.cancelRequest) throw new ActionError("Não há pedido de cancelamento esperando resposta.");
      const out = o.status === "entrega";
      await api.denyCancellation(id, out ? "OUT_FOR_DELIVERY" : "DISH_ALREADY_DONE", out ? "O pedido já saiu para entrega" : "O pedido já foi preparado");
      await patchInfo(storeSlug, code, { cancelRequest: false, notice: null });
      break;
    }
  }
  return {};
}

/** Motoboy: confere o código de entrega na plataforma (ou finaliza com justificativa). Devolve o erro ou null. */
export async function odCourierFinish(app: OdAppId, storeSlug: string, code: string, how: { code?: string; reason?: string }): Promise<{ erro: string } | { proof: string }> {
  const { o } = await load(app, storeSlug, code);
  const name = APP_NAME[app];
  const api = o.shop_id ? openDelivery(app, o.shop_id) : null;
  let proof: string;
  if (how.code !== undefined) {
    if (!/^\d{4,8}$/.test(how.code)) return { erro: "Digite o código de entrega que o cliente mostrar." };
    if (!api) return { erro: `A loja está desvinculada da ${name}. Fale com a loja.` };
    try {
      if (!(await api.validateCode(o.external_id, how.code))) return { erro: "Código não confere. Peça de novo ao cliente." };
    } catch (e) {
      console.error(`[${app}] código de entrega`, e);
      return { erro: `Não deu para conferir na ${name}. Tente de novo ou finalize sem o código.` };
    }
    proof = `código ${name}`;
  } else {
    const reason = (how.reason ?? "").trim().slice(0, 120);
    if (!reason) return { erro: "Diga por que vai finalizar sem o código." };
    proof = `sem código: ${reason}`;
  }
  // o aviso de entregue não prende o motoboy: se a plataforma falhar, a entrega fica registrada no Fornum
  await api?.delivered(o.external_id).catch((e) => console.error(`[${app}] entregue`, code, e));
  return { proof };
}
