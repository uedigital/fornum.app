import { connection } from "next/server";
import { loadPhoto } from "@/lib/data/photos";

/** Foto do cardápio. Pública: o endereço muda a cada foto nova, então pode ficar em cache para sempre. */
export async function GET(_req: Request, ctx: RouteContext<"/api/foto/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const p = await loadPhoto(id);
  if (!p) return new Response("Foto não encontrada.", { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
}
