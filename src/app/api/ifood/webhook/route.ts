import { createHmac, timingSafeEqual } from "node:crypto";
import { after, type NextRequest } from "next/server";
import { eventCode, processPending, recordEvents } from "@/lib/ifood/events";
import { ifoodOn } from "@/lib/ifood/client";

/** X-IFood-Signature: HMAC-SHA256 do corpo bruto com o clientSecret (hex; base64 também é aceito). */
function signed(body: Buffer, header: string | null): boolean {
  if (!header) return false;
  const mac = createHmac("sha256", process.env.IFOOD_CLIENT_SECRET!).update(body).digest();
  const got = header.trim().replace(/^sha256=/i, "");
  const given = /^[0-9a-f]{64}$/i.test(got) ? Buffer.from(got, "hex") : Buffer.from(got, "base64");
  return given.length === mac.length && timingSafeEqual(given, mac);
}

/** Avisos do iFood (endereço público; quem vale é a assinatura). Grava, responde rápido e processa depois. */
export async function POST(req: NextRequest) {
  if (!ifoodOn()) return Response.json({ erro: "iFood desligado." }, { status: 503 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > 1_000_000) return Response.json({ erro: "Corpo grande demais." }, { status: 413 });
  if (!signed(body, req.headers.get("x-ifood-signature"))) return Response.json({ erro: "Assinatura inválida." }, { status: 401 });
  let data: unknown;
  try {
    data = JSON.parse(body.toString("utf8"));
  } catch {
    return Response.json({ erro: "JSON inválido." }, { status: 400 });
  }
  const events = (Array.isArray(data) ? data : [data]).filter((e) => e && typeof e === "object" && eventCode(e) !== "KEEPALIVE");
  if (!events.length) return new Response(null, { status: 202 });
  try {
    await recordEvents(events);
  } catch (e) {
    // 5xx: o iFood manda de novo
    console.error("[ifood] webhook", e);
    return Response.json({ erro: "Não deu para gravar." }, { status: 500 });
  }
  after(() => processPending().catch((e) => console.error("[ifood] webhook", e)));
  return new Response(null, { status: 202 });
}
