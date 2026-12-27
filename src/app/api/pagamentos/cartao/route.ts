import { createCardOrder, toPublic, type CardData } from "@/lib/payments/mercadopago";
import { fail, mpFailure, readCustomer, readOrder } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req);
  if (r instanceof Response) return r;
  const { store, token, body } = r;
  const card = body.cartao as (CardData & { transaction_amount?: number }) | undefined;
  if (!card || typeof card.token !== "string" || typeof card.payment_method_id !== "string") return fail(400, "Dados do cartão incompletos.");
  // só crédito online (decisão da loja); o formulário já esconde débito
  if (body.tipo !== "credit_card") return fail(400, "No pagamento online aceitamos só cartão de crédito.");
  if (Math.round((card.transaction_amount ?? 0) * 100) !== body.totalCents) return fail(400, "O valor do cartão não confere com o pedido.");
  try {
    const order = await createCardOrder(token, store, body.pedido, body.totalCents, body.items, { ...card, installments: 1 }, readCustomer(body.cliente));
    return Response.json(toPublic(order));
  } catch (e) {
    return mpFailure(e);
  }
}
