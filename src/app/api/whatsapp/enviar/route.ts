import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { systemSecret } from "@/lib/data/secrets";
import { processEvents } from "@/lib/whatsapp/events";
import { flushWhatsApp } from "@/lib/whatsapp/outbox";

// depois de responder, o atendente ainda espera o modelo
export const maxDuration = 60;

/** Chamado pelo Supabase (pg_cron) a cada minuto quando há envio pendente. Pede a chave interna. */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const secret = await systemSecret("cron_whatsapp");
  const a = Buffer.from(auth);
  const b = Buffer.from(`Bearer ${secret}`);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return Response.json({ erro: "nao_autorizado" }, { status: 401 });
  await processEvents();
  return Response.json({ ok: true, ...(await flushWhatsApp(50)) });
}
