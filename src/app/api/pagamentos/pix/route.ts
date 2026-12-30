import { releaseOrder } from "@/lib/data/loyalty";
import { saveOrder } from "@/lib/data/orders";
import { createPixOrder, toPublic } from "@/lib/payments/mercadopago";
import { fail, mpFailure, mpItems, readOrder, token } from "../shared";

export async function POST(req: Request) {
  const r = await readOrder(req, "pix");
  if (r instanceof Response) return r;
  const { store, order, customer, customerId, body } = r;
  const tk = token(store);
  const drop = () => releaseOrder(store.slug, order.code, customer.phone);
  if (!tk || order.totalCents <= 0) {
    await drop();
    return tk ? fail(409, "O desconto cobriu o pedido inteiro. Volte e escolha pagar na entrega ou na retirada.") : fail(503, "nao_configurado");
  }
  const attempt = Number.isInteger(body.tentativa) ? (body.tentativa as number) : 0;
  try {
    const mp = await createPixOrder(tk, store, order.code, attempt, order.totalCents, mpItems(order), customer);
    const pub = toPublic(mp);
    // fica guardado como "aguardando": só aparece no kanban quando o Pix cair
    await saveOrder({ storeSlug: store.slug, order, customerId, customerName: `${customer.firstName} ${customer.lastName}`, customerPhone: customer.phone, method: "pix", paymentStatus: pub.status === "aprovado" ? "aprovado" : "aguardando", mpOrderId: mp.id });
    return Response.json({ ...pub, codigo: order.code, totalCents: order.totalCents });
  } catch (e) {
    await drop();
    return mpFailure(e);
  }
}
