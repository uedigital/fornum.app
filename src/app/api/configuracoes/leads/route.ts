import { connection, type NextRequest } from "next/server";
import { crmOn, flushLeads } from "@/lib/data/leads";
import { H_ROLE, isRole } from "@/lib/roles";

/** Botão "Reenviar ao CRM" do painel. Só o Administrador (o proxy já barra quem não entrou). */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if ((isRole(role) ? role : "admin") !== "admin") return Response.json({ erro: "Só o Administrador reenvia." }, { status: 403 });
  if (!crmOn()) return Response.json({ erro: "Faltam as variáveis UE_CRM_LEAD_URL e UE_CRM_TOKEN na Vercel." }, { status: 409 });
  return Response.json({ ok: true, ...(await flushLeads(50, true)) });
}
