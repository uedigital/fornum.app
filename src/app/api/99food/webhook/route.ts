import { after, type NextRequest } from "next/server";
import { parseBig, signed } from "@/lib/delivery-apps/client";
import { odOn } from "@/lib/delivery-apps/config";
import { processPending, recordEvents, storeOfMerchant } from "@/lib/delivery-apps/events";

/** Avisos da 99Food (endereço público; quem vale é a assinatura). Grava, responde rápido e processa depois. */
export async function POST(req: NextRequest) {
  if (!odOn("99food")) return Response.json({ erro: "99Food desligada." }, { status: 503 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > 1_000_000) return Response.json({ erro: "Corpo grande demais." }, { status: 413 });
  if (!signed("99food", body, req.headers.get("x-app-signature"))) return Response.json({ erro: "Assinatura inválida." }, { status: 401 });
  let data: unknown;
  try {
    data = parseBig(body.toString("utf8"));
  } catch {
    return Response.json({ erro: "JSON inválido." }, { status: 400 });
  }
  try {
    // loja não reconhecida: responde 204 e o polling (que sabe de quem é o token) pega o evento
    const store = await storeOfMerchant("99food", req.headers.get("x-app-merchantid") ?? "");
    if (!store) return new Response(null, { status: 204 });
    await recordEvents("99food", store, Array.isArray(data) ? data : [data]);
  } catch (e) {
    console.error("[99food] webhook", e);
    return Response.json({ erro: "Não deu para gravar." }, { status: 500 });
  }
  after(() => processPending("99food").catch((e) => console.error("[99food] webhook", e)));
  return new Response(null, { status: 204 });
}
