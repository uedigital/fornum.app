import type { NextRequest } from "next/server";
import { courierByToken, finishDelivery } from "@/lib/data/couriers";

/** O motoboy finaliza a entrega com o código do cliente (ou com justificativa). O link pessoal dele é a credencial. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { token?: string; pedido?: string; code?: string; reason?: string } | null;
  const courier = typeof b?.token === "string" ? await courierByToken(b.token) : null;
  if (!courier || courier.example) return Response.json({ erro: "Link inválido. Peça um novo para a loja." }, { status: 404 });
  if (typeof b!.pedido !== "string") return Response.json({ erro: "Pedido não informado." }, { status: 400 });
  const how = typeof b!.code === "string" ? { code: b!.code } : { reason: typeof b!.reason === "string" ? b!.reason : "" };
  const err = await finishDelivery(courier.storeSlug, courier.id, b!.pedido, how);
  return err ? Response.json({ erro: err }, { status: 409 }) : Response.json({ ok: true });
}
