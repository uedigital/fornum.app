import { createPixOrder, toPublic } from "@/lib/payments/mercadopago";
import { fail, mpFailure, readCustomer, readOrder } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req);
  if (r instanceof Response) return r;
  const { store, token, body } = r;
  const attempt = Number.isInteger(body.tentativa) ? (body.tentativa as number) : 0;
  // O Mercado Pago exige e-mail no Pix: vem do cadastro do cliente no Fornum.
  const payer = readCustomer(body.cliente);
  if (!payer) return fail(400, "Faltam seus dados (nome, WhatsApp e e-mail).");
  try {
    const order = await createPixOrder(token, store, body.pedido, attempt, body.totalCents, body.items, payer);
    return Response.json(toPublic(order));
  } catch (e) {
    return mpFailure(e);
  }
}
