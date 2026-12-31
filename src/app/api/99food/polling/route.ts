import type { NextRequest } from "next/server";
import { cronAllowed, runPolling } from "@/lib/delivery-apps/events";

/** Chamado pelo Supabase (pg_cron) a cada 30 s enquanto houver loja vinculada. Pede a chave interna. */
export async function POST(req: NextRequest) {
  if (!(await cronAllowed("99food", req.headers.get("authorization")))) return Response.json({ erro: "nao_autorizado" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await runPolling("99food")) });
  } catch (e) {
    console.error("[99food] polling", e);
    return Response.json({ erro: "O polling da 99Food falhou." }, { status: 502 });
  }
}
