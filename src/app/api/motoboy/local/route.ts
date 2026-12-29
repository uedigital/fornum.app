import type { NextRequest } from "next/server";
import { clearLocation, saveLocation } from "@/lib/data/courier-location";

/** O link do motoboy manda a posição (com permissão dele, enquanto a página está aberta). O token do link é a senha. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { token?: string; lat?: number; lng?: number; acc?: number; desligar?: boolean } | null;
  if (b?.desligar === true && typeof b.token === "string") {
    if (!(await clearLocation(b.token))) return Response.json({ erro: "Link inválido ou trocado pela loja." }, { status: 404 });
    return Response.json({ ok: true });
  }
  const lat = Number(b?.lat);
  const lng = Number(b?.lng);
  const acc = Math.round(Number(b?.acc ?? 0));
  if (typeof b?.token !== "string" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return Response.json({ erro: "Posição inválida." }, { status: 400 });
  const ok = await saveLocation(b.token, lat, lng, Number.isFinite(acc) ? Math.min(acc, 100000) : 0);
  if (!ok) return Response.json({ erro: "Link inválido ou trocado pela loja." }, { status: 404 });
  return Response.json({ ok: true });
}
