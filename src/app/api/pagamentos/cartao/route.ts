import { releaseOrder } from "@/lib/data/loyalty";
import { saveOrder } from "@/lib/data/orders";
import { createCardOrder, toPublic, type CardData } from "@/lib/payments/mercadopago";
import { fail, mpFailure, mpItems, readOrder, token } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req, "credito");
  if (r instanceof Response) return r;
  const { store, order, customer, customerId, body } = r;
  const tk = token(store);
  // qualquer saída sem cobrança devolve o cashback reservado
  const drop = () => releaseOrder(store.slug, order.code, customer.phone);
  const stop = async (status: number, erro: string) => {
    await drop();
    return fail(status, erro);
  };
  if (!tk) return stop(503, "nao_configurado");
  const card = body.cartao as (CardData & { transaction_amount?: number }) | undefined;
  if (!card || typeof card.token !== "string" || typeof card.payment_method_id !== "string") return stop(400, "Dados do cartão incompletos.");
  // só crédito online (decisão da loja); o formulário já esconde débito
  if (body.tipo !== "credit_card") return stop(400, "No pagamento online aceitamos só cartão de crédito.");
  if (Math.round((card.transaction_amount ?? 0) * 100) !== order.totalCents) return stop(400, "O valor do cartão não confere com o pedido.");
  try {
    const mp = await createCardOrder(tk, store, order.code, order.totalCents, mpItems(order), { ...card, installments: 1 }, customer);
    const pub = toPublic(mp);
    if (pub.status === "aprovado" || pub.status === "aguardando") {
      await saveOrder({ storeSlug: store.slug, order, customerId, customerName: `${customer.firstName} ${customer.lastName}`, customerPhone: customer.phone, method: "credito", paymentStatus: pub.status, mpOrderId: mp.id });
    } else await drop();
    return Response.json({ ...pub, codigo: order.code });
  } catch (e) {
    await drop();
    return mpFailure(e);
  }
}
