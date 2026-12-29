import type { NextRequest } from "next/server";
import { cronAllowed, flushConversions } from "@/lib/data/conversions";

/** Chamado pelo Supabase (pg_cron) a cada minuto quando há conversão pendente. Pede a chave interna. */
export async function POST(req: NextRequest) {
  if (!(await cronAllowed(req.headers.get("authorization")))) return Response.json({ erro: "nao_autorizado" }, { status: 401 });
  const r = await flushConversions(50);
  return Response.json({ ok: true, ...r });
}
