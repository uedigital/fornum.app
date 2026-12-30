import type { NextRequest } from "next/server";
import { ifoodCronAllowed, runPolling } from "@/lib/ifood/events";

/** Chamado pelo Supabase (pg_cron) a cada 30 s enquanto houver loja vinculada. Pede a chave interna. */
export async function POST(req: NextRequest) {
  if (!(await ifoodCronAllowed(req.headers.get("authorization")))) return Response.json({ erro: "nao_autorizado" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await runPolling()) });
  } catch (e) {
    console.error("[ifood] polling", e);
    return Response.json({ erro: "O polling do iFood falhou." }, { status: 502 });
  }
}
