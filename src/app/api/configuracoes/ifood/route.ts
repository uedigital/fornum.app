import { connection, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { getFlags, setFlags, type IfoodSteps } from "@/lib/data/flags";
import { IfoodError, ifoodOn } from "@/lib/ifood/client";
import { ensureIfoodJob, processPending, runPolling } from "@/lib/ifood/events";
import { getIfoodLink, ifoodErrors, linkIfood, retryIfoodErrors, setAutoAccept, setReadyMin, unlinkIfood } from "@/lib/ifood/stores";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });

/** Integração com o iFood. Só o Administrador. */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if ((isRole(role) ? role : "admin") !== "admin") return bad(403, "Só o Administrador mexe nas integrações.");
  const b = (await req.json().catch(() => null)) as { acao?: string; merchantId?: string; aceite?: boolean; minutos?: unknown; passo?: string } | null;
  const store = await getCurrentStore();
  // o que o Fornum não confere no iFood, o lojista marca na tela
  const markStep = async (passo: keyof IfoodSteps, feito: boolean) => setFlags(store.slug, { ifoodSteps: { ...(await getFlags(store.slug)).ifoodSteps, [passo]: feito } });
  try {
    if (b?.acao === "vincular") {
      const id = (b.merchantId ?? "").trim();
      if (!/^[A-Za-z0-9-]{6,60}$/.test(id)) return bad(400, "Cole o ID da loja no iFood (merchantId), sem espaços.");
      const err = await linkIfood(store.slug, id, req.headers.get(H_EMAIL));
      if (err) return bad(409, err);
      await ensureIfoodJob();
    } else if (b?.acao === "aceite") {
      await setAutoAccept(store.slug, b.aceite === true);
      await markStep("aceite", true);
    } else if (b?.acao === "pronto") {
      const min = Number(b.minutos);
      if (!Number.isInteger(min) || min < 3 || min > 60) return bad(400, "Use um número inteiro de 3 a 60 minutos.");
      await setReadyMin(store.slug, min);
    } else if (b?.acao === "passo") {
      if (b.passo !== "autorizado" && b.passo !== "aceite") return bad(400, "Passo inválido.");
      await markStep(b.passo, true);
    } else if (b?.acao === "desvincular") {
      await unlinkIfood(store.slug);
      await markStep("aceite", false);
    } else if (b?.acao === "reprocessar") {
      await retryIfoodErrors(store.slug);
      await processPending();
      // o que passou agora recebe o ACK no próximo polling
      if (ifoodOn()) await runPolling().catch(() => undefined);
    } else return bad(400, "Ação inválida.");
  } catch (e) {
    if (e instanceof IfoodError) return bad(502, e.message);
    console.error("[ifood] configurações", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true, vinculo: await getIfoodLink(store.slug), erros: await ifoodErrors(store.slug) });
}
