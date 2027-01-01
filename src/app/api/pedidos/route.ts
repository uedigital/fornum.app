import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { releaseOrder } from "@/lib/data/loyalty";
import { listLiveOrders, saveOrder } from "@/lib/data/orders";
import { odOnBoardPoll } from "@/lib/delivery-apps/events";
import { ifoodOnBoardPoll } from "@/lib/ifood/events";
import { openDisputes } from "@/lib/ifood/disputes";
import { closedIfood } from "@/lib/ifood/info";
import { fail, readOrder } from "../pagamentos/shared";

/** Pedido com pagamento na entrega (maquininha ou dinheiro): vai direto para o kanban. */
export async function POST(req: Request) {
  const r = await readOrder(req);
  if (r instanceof Response) return r;
  const { store, order, customer, customerId, body } = r;
  const method = body.metodo === "dinheiro" ? "dinheiro" : body.metodo === "maquininha" ? "maquininha" : null;
  const drop = async (erro: string) => {
    await releaseOrder(store.slug, order.code, customer.phone);
    return fail(400, erro);
  };
  if (!method) return drop("Forma de pagamento inválida.");
  if (method === "dinheiro" && order.changeForCents != null && order.changeForCents < order.totalCents) return drop("O troco precisa ser para um valor acima do total.");
  const saved = await saveOrder({ storeSlug: store.slug, order, customerId, customerName: `${customer.firstName} ${customer.lastName}`, customerPhone: customer.phone, method, paymentStatus: "na_entrega" });
  return Response.json({ ok: true, gravado: saved, codigo: order.code, totalCents: order.totalCents });
}

/** Pedidos abertos da loja para o kanban. */
export async function GET(req: NextRequest) {
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  // quadro ou cozinha abertos: reserva do pg_cron para o ciclo do iFood (no máximo 1 vez a cada 30 s por servidor)
  ifoodOnBoardPoll();
  odOnBoardPoll("99food");
  const orders = await listLiveOrders(store.slug);
  if (!orders) return fail(503, "sem_banco");
  // agora: relógio do servidor, para a contagem do pronto automático não depender do relógio do aparelho
  const [ifoodFechados, negociacoes] = await Promise.all([closedIfood(store.slug), openDisputes(store.slug)]);
  return Response.json({ orders, ifoodFechados, negociacoes, agora: new Date().toISOString() });
}
