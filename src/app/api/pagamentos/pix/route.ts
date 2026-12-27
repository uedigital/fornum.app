import { createPixOrder, toPublic } from "@/lib/payments/mercadopago";
import { mpFailure, readOrder } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req);
  if (r instanceof Response) return r;
  const { store, token, body } = r;
  const attempt = Number.isInteger(body.tentativa) ? (body.tentativa as number) : 0;
  // O Mercado Pago exige e-mail no Pix. O cliente não informa e-mail no Fornum,
  // então vai um endereço da plataforma (MP_PIX_PAYER_EMAIL).
  const email = process.env.MP_PIX_PAYER_EMAIL ?? "pedidos@fornum.app";
  try {
    const order = await createPixOrder(token, store, body.pedido, attempt, body.totalCents, body.items, email);
    return Response.json(toPublic(order));
  } catch (e) {
    return mpFailure(e);
  }
}
