import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { getFlags } from "@/lib/data/flags";
import { geocode, GeoError, mapsOn, routeLine, storeOrigin, tooManyLookups } from "@/lib/geo";

/** Rota de carro da loja até um endereço (pontos e desenho), para o mapa da tela Entrega. Só equipe. */
export async function GET(req: NextRequest) {
  await connection();
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  const address = (req.nextUrl.searchParams.get("endereco") ?? "").trim().slice(0, 200);
  if (address.length < 5) return Response.json({ erro: "Informe o endereço." }, { status: 400 });
  if (!mapsOn()) return Response.json({ erro: "A chave do Google Maps não está configurada." }, { status: 409 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (await tooManyLookups(ip)) return Response.json({ erro: "Muitas consultas seguidas. Aguarde alguns minutos." }, { status: 429 });
  try {
    const origin = await storeOrigin(store.slug);
    if (!origin) return Response.json({ erro: "Cadastre o endereço da loja em Configurações." }, { status: 409 });
    const { address: a } = await getFlags(store.slug);
    const to = await geocode(address, a ? `${a.city}, ${a.state}` : store.city);
    const route = await routeLine(origin, to);
    return Response.json(
      { from: { lat: origin.lat, lng: origin.lng }, to: { lat: to.lat, lng: to.lng, endereco: to.formatted }, km: route.km, polyline: route.polyline },
      { headers: { "Cache-Control": "private, max-age=3600" } },
    );
  } catch (e) {
    return Response.json({ erro: e instanceof GeoError ? e.message : "Não conseguimos traçar a rota agora." }, { status: 502 });
  }
}
