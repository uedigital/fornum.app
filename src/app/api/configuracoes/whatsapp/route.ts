import { connection, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { connectAccount, disconnectAccount, setNotice, syncPhone } from "@/lib/whatsapp/account";
import { GraphError, waOn } from "@/lib/whatsapp/graph";
import { ensureNotices, NOTICES, refreshTemplates } from "@/lib/whatsapp/templates";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });

/** Conexão e avisos do WhatsApp. Só o Administrador. */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && role !== "admin") return bad(403, "Só o Administrador mexe nas integrações.");
  if (!waOn()) return bad(409, "A integração com o WhatsApp ainda não está ligada no servidor.");
  const b = (await req.json().catch(() => null)) as { acao?: string; code?: string; wabaId?: string; phoneNumberId?: string | null; aviso?: string; ligado?: boolean } | null;
  const store = (await getCurrentStore()).slug;
  try {
    if (b?.acao === "conectar") {
      const id = /^\d{5,30}$/;
      if (typeof b.code !== "string" || !b.code || !id.test(b.wabaId ?? "") || (b.phoneNumberId && !id.test(b.phoneNumberId))) return bad(400, "A Meta não devolveu os dados da conexão. Tente de novo.");
      const err = await connectAccount(store, { code: b.code, wabaId: b.wabaId!, phoneNumberId: b.phoneNumberId }, req.headers.get(H_EMAIL));
      if (err) return bad(409, err);
    } else if (b?.acao === "desconectar") await disconnectAccount(store);
    else if (b?.acao === "aviso") {
      const n = NOTICES.find((x) => x.kind === b.aviso);
      if (!n) return bad(400, "Aviso inválido.");
      await setNotice(store, n.kind, b.ligado === true);
    } else if (b?.acao === "modelos") {
      const err = await ensureNotices(store);
      await refreshTemplates(store);
      if (err) return bad(502, err);
    } else if (b?.acao === "sincronizar") await syncPhone(store);
    else return bad(400, "Ação inválida.");
  } catch (e) {
    if (e instanceof GraphError) return bad(502, `A Meta não aceitou: ${e.message}`);
    console.error("[whatsapp] configurações", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true });
}
