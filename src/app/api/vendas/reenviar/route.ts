import { flushLeads, leadCronAllowed } from "@/lib/data/leads";

/** Chamado pelo Supabase (pg_cron) quando há contato da página de vendas pendente. Pede a chave interna. */
export async function POST(req: Request) {
  if (!(await leadCronAllowed(req.headers.get("authorization")))) return Response.json({ erro: "nao_autorizado" }, { status: 401 });
  return Response.json({ ok: true, ...(await flushLeads(50)) });
}
