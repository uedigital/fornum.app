import type { NextRequest } from "next/server";
import { getCourierApp } from "@/lib/data";
import { saveCheck } from "@/lib/data/courier-checks";

/** O motoboy confirma que recebeu os pedidos. O link pessoal dele é a credencial. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { token?: string; pedidos?: unknown } | null;
  const app = typeof b?.token === "string" ? await getCourierApp(b.token) : null;
  if (!app) return Response.json({ erro: "Link inválido. Peça um novo para a loja." }, { status: 404 });
  const mine = app.orders.map((o) => o.order.code);
  const sent = Array.isArray(b!.pedidos) ? b!.pedidos.filter((x): x is string => typeof x === "string") : [];
  // só vale conferir exatamente os pedidos que estão com ele agora
  if (sent.length !== mine.length || mine.some((c) => !sent.includes(c))) {
    return Response.json({ erro: "A lista de pedidos mudou. Atualize a página e confira de novo." }, { status: 409 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const check = await saveCheck(app.store.slug, app.courier.id, mine, ip);
  return Response.json({ ok: true, check });
}
