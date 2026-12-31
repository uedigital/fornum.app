import { connection, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { H_ROLE } from "@/lib/roles";
import { getAccount } from "@/lib/whatsapp/account";
import { resolverPeloQuadro } from "@/lib/whatsapp/atendente";
import { whatsappOnPoll } from "@/lib/whatsapp/events";
import { GraphError, waOn } from "@/lib/whatsapp/graph";
import { getThread, helloContact, listContacts, markRead, registerContact, reply } from "@/lib/whatsapp/inbox";
import { isTestAccount } from "@/lib/whatsapp/test-mode";
import { TEST_RECIPIENT, TEST_WINDOW, WINDOW_CLOSED } from "@/lib/whatsapp/types";

// o ciclo depois da resposta pode incluir o atendente, que espera o modelo
export const maxDuration = 60;

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const noStore = { headers: { "Cache-Control": "no-store" } };
/** Administrador e Gerente. Sem login configurado (local) vale como Administrador. */
const allowed = (req: NextRequest) => req.headers.get(H_ROLE) !== "cozinha";

/** Consulta do painel (a cada 5 s): lista de conversas e, com ?id=, as mensagens de uma. */
export async function GET(req: NextRequest) {
  await connection();
  if (!allowed(req)) return bad(403, "Só Administrador ou Gerente vê as conversas.");
  const store = (await getCurrentStore()).slug;
  const account = waOn() ? await getAccount(store) : null;
  if (!account || account.status === "desconectado") return Response.json({ connected: false }, noStore);
  whatsappOnPoll(store);
  const id = Number(req.nextUrl.searchParams.get("id"));
  const thread = Number.isInteger(id) && id > 0 ? await getThread(store, id) : null;
  // o aviso de reconexão no quadro é só do Administrador (o Gerente não mexe em integrações)
  const renew = req.headers.get(H_ROLE) !== "gerente" && account.connection !== "ok" ? { state: account.connection, until: account.expiresAt } : undefined;
  return Response.json({ connected: true, test: account.test, renew, phone: account.phone, contacts: await listContacts(store), thread }, noStore);
}

export async function POST(req: NextRequest) {
  await connection();
  if (!allowed(req)) return bad(403, "Só Administrador ou Gerente usa as conversas.");
  if (!waOn()) return bad(409, "WhatsApp desligado.");
  const b = (await req.json().catch(() => null)) as { acao?: string; id?: number; texto?: string } | null;
  const id = Number(b?.id);
  if (!b || !Number.isInteger(id) || id <= 0) return bad(400, "Conversa inválida.");
  const store = (await getCurrentStore()).slug;
  try {
    if (b.acao === "lida") await markRead(store, id);
    else if (b.acao === "resolver") {
      const err = await resolverPeloQuadro(store, id);
      if (err) return bad(404, err);
    } else if (b.acao === "cadastrar") {
      const err = await registerContact(store, id);
      if (err) return bad(400, err);
    } else if (b.acao === "enviar") {
      const text = typeof b.texto === "string" ? b.texto.trim() : "";
      if (!text || text.length > 4096) return bad(400, "Escreva a mensagem.");
      const err = await reply(store, id, text);
      if (err) return bad(409, err);
    } else if (b.acao === "hello") {
      const err = await helloContact(store, id);
      if (err) return bad(409, err);
    } else return bad(400, "Ação inválida.");
  } catch (e) {
    // 131047: a Meta considera a janela fechada
    if (e instanceof GraphError && e.code === 190) return bad(409, "A conexão do WhatsApp venceu. O Administrador precisa reconectar em Integrações.");
    if (e instanceof GraphError && e.code === 131030) return bad(409, TEST_RECIPIENT);
    if (e instanceof GraphError && e.code === 131047 && (await isTestAccount(store))) return bad(409, TEST_WINDOW);
    if (e instanceof GraphError) return bad(e.code === 131047 ? 409 : 502, e.code === 131047 ? WINDOW_CLOSED : `A Meta não aceitou: ${e.message}`);
    console.error("[whatsapp] conversa", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true });
}
