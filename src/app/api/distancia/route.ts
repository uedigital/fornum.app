import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { getFlags } from "@/lib/data/flags";
import { quote } from "@/lib/delivery";
import { distanceTo, GeoError, mapsOn, storeOrigin, tooManyLookups } from "@/lib/geo";

/** O cardápio pergunta a distância e a taxa de um endereço. Quem calcula é o servidor. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { loja?: string; endereco?: string } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  const address = typeof b?.endereco === "string" ? b.endereco.trim().slice(0, 200) : "";
  if (address.length < 5) return Response.json({ erro: "Informe a rua, o número e o bairro." }, { status: 400 });
  const { delivery, address: storeAddr } = await getFlags(store.slug);
  if (!mapsOn()) return Response.json({ erro: "A entrega ainda não está disponível nesta loja. Escolha retirar na loja." }, { status: 409 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (await tooManyLookups(ip)) return Response.json({ erro: "Muitas consultas seguidas. Aguarde alguns minutos." }, { status: 429 });
  try {
    const origin = await storeOrigin(store.slug);
    if (!origin) return Response.json({ erro: "A entrega ainda não está disponível nesta loja. Escolha retirar na loja." }, { status: 409 });
    const d = await distanceTo(store.slug, origin, address, storeAddr ? `${storeAddr.city}, ${storeAddr.state}` : store.city);
    const q = quote(delivery.bands, delivery.settings, d.km);
    return Response.json({ km: d.km, endereco: d.formatted, dentro: q.ok });
  } catch (e) {
    return Response.json({ erro: e instanceof GeoError ? e.message : "Não conseguimos calcular a distância agora." }, { status: 409 });
  }
}
