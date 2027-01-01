import { connection, type NextRequest } from "next/server";
import { headers } from "next/headers";
import { getCurrentStore } from "@/lib/data";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { publicSub } from "@/lib/data/flags";
import { menuUrl } from "@/lib/store-url";
import { cleanTag } from "@/lib/customer-tags";
import { audience, cancelCampaign, createCampaign, createMarketingTemplate, type Audience } from "@/lib/whatsapp/campaigns";
import { GraphError, waOn } from "@/lib/whatsapp/graph";
import { refreshTemplates } from "@/lib/whatsapp/templates";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Campanhas. Só o Administrador. */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && role !== "admin") return bad(403, "Só o Administrador mexe nas campanhas.");
  if (!waOn()) return bad(409, "A integração com o WhatsApp ainda não está ligada no servidor.");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const store = (await getCurrentStore()).slug;
  const filter = (["todos", "sem_pedir", "pediram", "etiqueta"].includes(str(b?.publico)) ? str(b?.publico) : "todos") as Audience;
  const days = Math.min(365, Math.max(1, Math.round(Number(b?.dias)) || 30));
  try {
    if (b?.acao === "publico") return Response.json({ total: (await audience(store, filter, days, cleanTag(b.etiqueta))).length });
    if (b?.acao === "modelo") {
      const h = await headers();
      const menu = menuUrl(store, await publicSub(store), `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`);
      const err = await createMarketingTemplate(store, { name: str(b.nome), body: str(b.texto), buttonText: str(b.botao) }, menu);
      if (err) return bad(400, err);
    } else if (b?.acao === "atualizar") await refreshTemplates(store);
    else if (b?.acao === "campanha") {
      const err = await createCampaign(store, { name: str(b.nome), template: str(b.modelo), audience: filter, days, tag: cleanTag(b.etiqueta), at: str(b.quando) || null }, req.headers.get(H_EMAIL));
      if (err) return bad(400, err);
    } else if (b?.acao === "cancelar" && Number.isInteger(Number(b.id))) await cancelCampaign(store, Number(b.id));
    else return bad(400, "Ação inválida.");
  } catch (e) {
    if (e instanceof GraphError) return bad(502, `A Meta não aceitou: ${e.message}`);
    console.error("[whatsapp] campanhas", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true });
}
