import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { storeClock } from "@/lib/data/schedule";

/** Horários da próxima abertura para o atendente (com login), mesmo com o agendamento desligado. */
export async function GET(req: NextRequest) {
  await connection();
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  return Response.json(await storeClock(store.slug, undefined, undefined, true), { headers: { "Cache-Control": "no-store" } });
}
