import { createHmac, timingSafeEqual } from "node:crypto";
import { after, type NextRequest } from "next/server";
import { processEvents, recordEvent } from "@/lib/whatsapp/events";
import { waOn } from "@/lib/whatsapp/graph";

const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

// depois de responder, o atendente ainda espera o modelo
export const maxDuration = 60;

/** Verificação do endereço, feita pela Meta ao cadastrar o webhook. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (!waOn()) return new Response("desligado", { status: 503 });
  const ok = p.get("hub.mode") === "subscribe" && same(Buffer.from(p.get("hub.verify_token") ?? ""), Buffer.from(process.env.WHATSAPP_VERIFY_TOKEN!));
  return ok ? new Response(p.get("hub.challenge") ?? "") : new Response("token inválido", { status: 403 });
}

/** Avisos da Meta (endereço público; quem vale é a assinatura). Grava, responde rápido e processa depois. */
export async function POST(req: NextRequest) {
  if (!waOn()) return Response.json({ erro: "WhatsApp desligado." }, { status: 503 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > 8_000_000) return Response.json({ erro: "Corpo grande demais." }, { status: 413 });
  const mac = createHmac("sha256", process.env.META_APP_SECRET!).update(body).digest("hex");
  if (!same(Buffer.from(req.headers.get("x-hub-signature-256") ?? ""), Buffer.from(`sha256=${mac}`))) return Response.json({ erro: "Assinatura inválida." }, { status: 401 });
  let data: unknown;
  try {
    data = JSON.parse(body.toString("utf8"));
  } catch {
    return Response.json({ erro: "JSON inválido." }, { status: 400 });
  }
  try {
    await recordEvent(body, data);
  } catch (e) {
    // 5xx: a Meta manda de novo
    console.error("[whatsapp] webhook", e);
    return Response.json({ erro: "Não deu para gravar." }, { status: 500 });
  }
  after(() => processEvents().catch((e) => console.error("[whatsapp] webhook", e)));
  return new Response("ok");
}
