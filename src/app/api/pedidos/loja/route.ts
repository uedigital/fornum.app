import { connection, type NextRequest } from "next/server";
import { flushOnPoll } from "@/lib/data/conversions";
import { getStoreBySlug } from "@/lib/data";
import { getFlags, setFlags } from "@/lib/data/flags";
import { storeClock } from "@/lib/data/schedule";
import { odOnBoardPoll } from "@/lib/delivery-apps/events";
import { ifoodOnBoardPoll } from "@/lib/ifood/events";
import { whatsappOnPoll } from "@/lib/whatsapp/events";
import { currentPeriod, nextBoundary, nextOpening } from "@/lib/hours";
import { getEmail, getRole } from "@/lib/role-header";

const MAX_OPEN_MS = 60 * 60_000;

/** A loja como o cliente vê agora (aberta, fechada ou pausada), para o quadro de pedidos. */
export async function GET(req: NextRequest) {
  await connection();
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  // quadro aberto: aproveita para reenviar conversão que ficou pendente
  flushOnPoll(store.slug);
  ifoodOnBoardPoll();
  odOnBoardPoll("99food");
  whatsappOnPoll(store.slug);
  return Response.json(await storeClock(store.slug), { headers: { "Cache-Control": "no-store" } });
}

/**
 * Abrir ou fechar (pausar) a loja pelo quadro, por cima do horário salvo.
 * Abrir fora do horário vale 1 h (ou até a abertura do horário, se vier antes). Abrir de novo soma mais 1 h a partir de agora.
 * Pausar: 15, 30, 45 ou 60 min (reabre sozinha) ou até o fim do turno. Abrir antes desfaz a pausa.
 */
export async function POST(req: NextRequest) {
  await connection();
  const role = await getRole();
  if (role === "cozinha") return Response.json({ erro: "Só Administrador ou Gerente abre e fecha a loja." }, { status: 403 });
  let body: { loja?: string; acao?: string; motivo?: string; minutos?: number | null } = {};
  try { body = await req.json(); } catch { /* corpo inválido */ }
  const store = await getStoreBySlug(body.loja ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  if (body.acao !== "abrir" && body.acao !== "fechar") return Response.json({ erro: "Ação inválida." }, { status: 400 });
  const minutes = body.minutos ?? null;
  if (body.acao === "fechar" && minutes !== null && ![15, 30, 45, 60].includes(minutes)) return Response.json({ erro: "Pausa de 15, 30, 45 ou 60 minutos, ou até o fim do turno." }, { status: 400 });
  const reason = typeof body.motivo === "string" ? body.motivo.trim().replace(/\s+/g, " ").slice(0, 140) : "";
  const { hours } = await getFlags(store.slug);
  const now = Date.now();
  const cur = currentPeriod(hours, now);
  const scheduleOpen = cur !== null;
  const by = (await getEmail()) ?? role;
  let override = null;
  if (body.acao === "abrir") {
    if (!scheduleOpen) {
      const next = nextOpening(hours, now)?.start ?? Infinity;
      override = { state: "open" as const, reason: "", until: Math.min(next, now + MAX_OPEN_MS), at: now, by };
    }
  } else if (scheduleOpen || reason || minutes) {
    // pausa com tempo: volta sozinha; sem tempo: fecha até o fim do turno (a próxima virada do horário)
    const end = nextBoundary(hours, now);
    const until = minutes ? Math.min(now + minutes * 60_000, end ?? Infinity) : end;
    override = { state: "closed" as const, reason, until, at: now, by };
  }
  await setFlags(store.slug, { override });
  return Response.json(await storeClock(store.slug), { headers: { "Cache-Control": "no-store" } });
}
