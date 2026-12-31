import { connection, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { getFlags, setFlags } from "@/lib/data/flags";
import { OdError } from "@/lib/delivery-apps/client";
import { ensureOdJob, processPending, runPolling } from "@/lib/delivery-apps/events";
import { eventErrors, getLink, linkStore, retryErrors, setAutoAccept, setReadyMin, unlinkStore } from "@/lib/delivery-apps/stores";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const STEPS = ["conta", "teste", "homologado"] as const;

/** Integração com a 99Food. Só o Administrador. */
export async function POST(req: NextRequest) {
  await connection();
  const role = req.headers.get(H_ROLE);
  if ((isRole(role) ? role : "admin") !== "admin") return bad(403, "Só o Administrador mexe nas integrações.");
  const b = (await req.json().catch(() => null)) as { acao?: string; aceite?: boolean; minutos?: unknown; passo?: string } | null;
  const store = await getCurrentStore();
  try {
    if (b?.acao === "vincular") {
      const err = await linkStore("99food", store.slug, req.headers.get(H_EMAIL));
      if (err) return bad(409, err);
      await ensureOdJob("99food");
    } else if (b?.acao === "aceite") {
      await setAutoAccept("99food", store.slug, b.aceite === true);
    } else if (b?.acao === "pronto") {
      // vazio = desligado
      const min = b.minutos === "" || b.minutos === null ? null : Number(b.minutos);
      if (min !== null && (!Number.isInteger(min) || min < 3 || min > 60)) return bad(400, "Use um número inteiro de 3 a 60 minutos, ou deixe vazio para desligar.");
      await setReadyMin("99food", store.slug, min);
    } else if (b?.acao === "passo") {
      const passo = STEPS.find((x) => x === b.passo);
      if (!passo) return bad(400, "Passo inválido.");
      await setFlags(store.slug, { food99Steps: { ...(await getFlags(store.slug)).food99Steps, [passo]: true } });
    } else if (b?.acao === "desvincular") {
      await unlinkStore("99food", store.slug);
    } else if (b?.acao === "reprocessar") {
      await retryErrors("99food", store.slug);
      await processPending("99food");
      await runPolling("99food").catch(() => undefined);
    } else return bad(400, "Ação inválida.");
  } catch (e) {
    if (e instanceof OdError) return bad(502, e.message);
    console.error("[99food] configurações", e);
    return bad(500, "Não deu para concluir. Tente de novo.");
  }
  return Response.json({ ok: true, vinculo: await getLink("99food", store.slug), erros: await eventErrors("99food", store.slug) });
}
