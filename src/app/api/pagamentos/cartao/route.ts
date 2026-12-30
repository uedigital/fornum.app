import { saveOrder } from "@/lib/data/orders";
import { createCardOrder, toPublic, type CardData } from "@/lib/payments/mercadopago";
import { fail, mpFailure, mpItems, readOrder, token } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req);
  if (r instanceof Response) return r;
  const { store, order, customer, customerId, body } = r;
  const tk = token(store);
  if (!tk) return fail(503, "nao_configurado");
  const card = body.cartao as (CardData & { transaction_amount?: number }) | undefined;
  if (!card || typeof card.token !== "string" || typeof card.payment_method_id !== "string") return fail(400, "Dados do cartão incompletos.");
  // só crédito online (decisão da loja); o formulário já esconde débito
  if (body.tipo !== "credit_card") return fail(400, "No pagamento online aceitamos só cartão de crédito.");
  if (Math.round((card.transaction_amount ?? 0) * 100) !== order.totalCents) return fail(400, "O valor do cartão não confere com o pedido.");
  try {
    const mp = await createCardOrder(tk, store, order.code, order.totalCents, mpItems(order), { ...card, installments: 1 }, customer);
    const pub = toPublic(mp);
    if (pub.status === "aprovado" || pub.status === "aguardando") {
      await saveOrder({ storeSlug: store.slug, order, customerId, customerName: `${customer.firstName} ${customer.lastName}`, customerPhone: customer.phone, method: "credito", paymentStatus: pub.status, mpOrderId: mp.id });
    }
    return Response.json({ ...pub, codigo: order.code });
  } catch (e) {
    return mpFailure(e);
  }
}
