import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { ActionError } from "@/lib/ifood/actions";
import { fetchEvidence, IfoodError } from "@/lib/ifood/client";
import { answerDispute, disputePhoto } from "@/lib/ifood/disputes";
import type { DisputeAnswer } from "@/lib/ifood/dispute-types";
import { H_EMAIL, H_ROLE } from "@/lib/roles";
import { fail } from "../../../pagamentos/shared";

const kitchen = (req: NextRequest) => req.headers.get(H_ROLE) === "cozinha";

/** Resposta da loja a um pedido de cancelamento ou reembolso do cliente (protegida pelo proxy). */
export async function POST(req: NextRequest) {
  if (kitchen(req)) return fail(403, "A Cozinha não responde negociações.");
  const b = (await req.json().catch(() => null)) as (DisputeAnswer & { loja?: string; id?: string }) | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  if (!b || typeof b.id !== "string" || !["aceitar", "recusar", "propor"].includes(b.resposta)) return fail(400, "Resposta inválida.");
  try {
    await answerDispute(store.slug, b.id, b, req.headers.get(H_EMAIL) ?? "painel");
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ActionError) return fail(e.status, e.message);
    if (e instanceof IfoodError) return fail(502, e.message);
    console.error("[ifood] negociação", e);
    return fail(500, "Não deu para falar com o iFood. Tente de novo.");
  }
}

/** Foto que o cliente mandou: o iFood só entrega com o token do app, então passa por aqui. */
export async function GET(req: NextRequest) {
  if (kitchen(req)) return fail(403, "A Cozinha não vê negociações.");
  const q = req.nextUrl.searchParams;
  const store = await getStoreBySlug(q.get("loja") ?? "");
  const url = store && (await disputePhoto(store.slug, q.get("id") ?? "", Number(q.get("n")) || 0));
  const photo = url ? await fetchEvidence(url).catch(() => null) : null;
  if (!photo) return fail(404, "Foto não encontrada.");
  return new Response(photo.body, { headers: { "Content-Type": photo.type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });
}
