import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { liveLocations, locationsOff } from "@/lib/data/courier-location";
import { storeOrigin } from "@/lib/geo";

/** Onde estão os motoboys agora (só equipe). */
export async function GET(req: NextRequest) {
  await connection();
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store) return Response.json({ erro: "Loja não encontrada." }, { status: 404 });
  const origin = await storeOrigin(store.slug).catch(() => null);
  return Response.json({ locais: await liveLocations(store.slug, origin), desligados: await locationsOff(store.slug) }, { headers: { "Cache-Control": "no-store" } });
}
