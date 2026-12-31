import { connection, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { chooseNumber, connectAccount, connectTest, disconnectAccount, dropPending, setNotice, syncPhone } from "@/lib/whatsapp/account";
import { GraphError, waOn } from "@/lib/whatsapp/graph";
import { sendHello } from "@/lib/whatsapp/inbox";
import { waNumber } from "@/lib/whatsapp/phone";
import { ensureNotices, NOTICES, refreshTemplates } from "@/lib/whatsapp/templates";
import { TEST_RECIPIENT } from "@/lib/whatsapp/types";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });

/** Conexão e avisos do WhatsApp. Só o Administrador. */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && role !== "admin") return bad(403, "Só o Administrador mexe nas integrações.");
  if (!waOn()) return bad(409, "A integração com o WhatsApp ainda não está ligada no servidor.");
  const b = (await req.json().catch(() => null)) as { acao?: string; code?: string; wabaId?: string; phoneNumberId?: string | null; pageUrl?: string; aviso?: string; ligado?: boolean; celular?: string } | null;
  const store = (await getCurrentStore()).slug;
  try {
    const id = /^\d{5,30}$/;
    if (b?.acao === "conectar") {
      // sem wabaId a conta é descoberta pelo token
      if (typeof b.code !== "string" || !b.code || (b.wabaId && !id.test(b.wabaId)) || (b.phoneNumberId && !id.test(b.phoneNumberId))) return bad(400, "A Meta não devolveu os dados da conexão. Tente de novo.");
      const r = await connectAccount(store, { code: b.code, wabaId: b.wabaId || undefined, phoneNumberId: b.phoneNumberId, pageUrl: typeof b.pageUrl === "string" ? b.pageUrl.slice(0, 500) : undefined }, req.headers.get(H_EMAIL));
      if (r) return "erro" in r ? bad(409, r.erro) : Response.json(r);
    } else if (b?.acao === "conectar_teste") {
      const err = await connectTest(store, req.headers.get(H_EMAIL));
      if (err) return bad(409, err);
    } else if (b?.acao === "teste_hello") {
      const to = typeof b.celular === "string" ? waNumber(b.celular) : null;
      if (!to) return bad(400, "Digite o celular com DDD.");
      const err = await sendHello(store, to);
      if (err) return bad(409, err);
    } else if (b?.acao === "escolher") {
      if (!id.test(b.wabaId ?? "") || !id.test(b.phoneNumberId ?? "")) return bad(400, "Escolha um dos números da lista.");
      const r = await chooseNumber(store, b.wabaId!, b.phoneNumberId!, req.headers.get(H_EMAIL));
      if (r) return "erro" in r ? bad(409, r.erro) : Response.json(r);
    } else if (b?.acao === "cancelar_escolha") await dropPending(store);
    else if (b?.acao === "desconectar") await disconnectAccount(store);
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
    if (e instanceof GraphError && e.code === 131030) return bad(409, TEST_RECIPIENT);
    if (e instanceof GraphError) return bad(502, `A Meta não aceitou: ${e.message}`);
    console.error("[whatsapp] configurações", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true });
}
