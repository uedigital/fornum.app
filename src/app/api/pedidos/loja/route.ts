import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { getFlags, setFlags } from "@/lib/data/flags";
import { storeClock } from "@/lib/data/schedule";
import { currentPeriod, nextBoundary, nextOpening } from "@/lib/hours";
import { getEmail, getRole } from "@/lib/role-header";

const MAX_OPEN_MS = 60 * 60_000;

/** A loja como o cliente vê agora (aberta, fechada ou pausada), para o quadro de pedidos. */
export async function GET(req: NextRequest) {
  await connection();
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  return Response.json(await storeClock(store.slug), { headers: { "Cache-Control": "no-store" } });
}

/**
 * Abrir ou fechar (pausar) a loja pelo quadro, por cima do horário salvo.
 * Abrir fora do horário vale 1 h (ou até a abertura do horário, se vier antes). Abrir de novo soma mais 1 h a partir de agora.
 * Pausar vale até o fim do expediente (ou até alguém abrir de novo).
 */
export async function POST(req: NextRequest) {
  await connection();
  const role = await getRole();
  if (role === "cozinha") return Response.json({ erro: "Só Administrador ou Gerente abre e fecha a loja." }, { status: 403 });
  let body: { loja?: string; acao?: string; motivo?: string } = {};
  try { body = await req.json(); } catch { /* corpo inválido */ }
  const store = await getStoreBySlug(body.loja ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  if (body.acao !== "abrir" && body.acao !== "fechar") return Response.json({ erro: "Ação inválida." }, { status: 400 });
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
  } else if (scheduleOpen || reason) {
    override = { state: "closed" as const, reason, until: nextBoundary(hours, now), at: now, by };
  }
  await setFlags(store.slug, { override });
  return Response.json(await storeClock(store.slug), { headers: { "Cache-Control": "no-store" } });
}
