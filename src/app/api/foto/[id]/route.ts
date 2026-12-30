import { connection } from "next/server";
import sharp from "sharp";
import { PHOTO_WIDTHS } from "@/lib/img";
import { loadPhoto } from "@/lib/data/photos";

/** Foto do cardápio. Pública: o endereço muda a cada foto nova, então pode ficar em cache para sempre.
 * Com ?w= (só as larguras da lista, para ninguém encher o cache de variações) devolve reduzida. */
export async function GET(req: Request, ctx: RouteContext<"/api/foto/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const p = await loadPhoto(id);
  if (!p) return new Response("Foto não encontrada.", { status: 404 });
  const w = Number(new URL(req.url).searchParams.get("w"));
  const data = PHOTO_WIDTHS.includes(w) ? await sharp(p.data).resize({ width: w, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer() : p.data;
  // s-maxage: a CDN da Vercel guarda a resposta e a função só roda na primeira vez de cada tamanho
  return new Response(new Uint8Array(data), { headers: { "Content-Type": PHOTO_WIDTHS.includes(w) ? "image/webp" : p.mime, "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" } });
}
