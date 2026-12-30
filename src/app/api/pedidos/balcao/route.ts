import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { newStaffCode, saveOrder, staffCustomer } from "@/lib/data/orders";
import { H_EMAIL, H_ROLE } from "@/lib/roles";
import { checkIncoming, fail } from "../../pagamentos/shared";

/**
 * Pedido lançado pela loja (telefone ou balcão). Só com login (o proxy confere) e
 * nunca pela Cozinha. Passa pela mesma conferência do cardápio: preço pelo cardápio
 * salvo, distância pelo Google Maps, taxa e total. Com a loja fechada, o atendente põe
 * o pedido na fila da abertura ou num horário agendado (mesmo com o agendamento desligado).
 */
export async function POST(req: NextRequest) {
  if (req.headers.get(H_ROLE) === "cozinha") return fail(403, "A Cozinha não lança pedidos.");
  const body = (await req.json().catch(() => null)) as {
    loja?: string; canal?: string; cliente?: { nome?: string; telefone?: string }; metodo?: string; pedido?: Record<string, unknown>;
  } | null;
  const store = await getStoreBySlug(body?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  const canal = body!.canal === "balcao" ? "balcao" : "telefone";
  const nome = (body!.cliente?.nome ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const phone = (body!.cliente?.telefone ?? "").replace(/\D/g, "");
  if (nome.length < 2) return fail(400, "Informe o nome do cliente.");
  // no balcão o telefone é opcional; por telefone, obrigatório (é o código de entrega e o contato)
  if (canal === "telefone" || body!.pedido?.type === "delivery" || phone) {
    if (phone.length < 10 || phone.length > 11) return fail(400, "Informe o telefone com DDD.");
  }
  const method = body!.metodo === "dinheiro" ? "dinheiro" : body!.metodo === "maquininha" ? "maquininha" : null;
  if (!method) return fail(400, "Escolha a forma de pagamento.");

  const code = await newStaffCode(store.slug, canal === "balcao" ? "B" : "T");
  const order = await checkIncoming(store, { ...body!.pedido, code }, true);
  if (order instanceof Response) return order;
  if (method === "dinheiro" && order.changeForCents != null && order.changeForCents < order.totalCents) return fail(400, "O troco precisa ser para um valor acima do total.");

  const [first, ...rest] = nome.split(" ");
  const customerId = phone ? await staffCustomer(store.slug, first, rest.join(" "), phone) : null;
  const saved = await saveOrder({
    storeSlug: store.slug, order, customerId: customerId as string, customerName: nome, customerPhone: phone,
    method, paymentStatus: "na_entrega", origin: canal, createdBy: req.headers.get(H_EMAIL),
  });
  if (!saved) return fail(503, "Sem banco: o pedido não foi gravado.");
  return Response.json({ ok: true, code: order.code, totalCents: order.totalCents, feeCents: order.feeCents, distanceKm: order.distanceKm });
}
