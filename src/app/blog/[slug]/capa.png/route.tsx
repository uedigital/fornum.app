import { ImageResponse } from "next/og";
import { getPost, POSTS } from "@/content/blog";

export const generateStaticParams = () => POSTS.map(({ slug }) => ({ slug }));

/** Capa do artigo (1200x630) para o Google, o WhatsApp e as redes. */
export async function GET(_: Request, { params }: RouteContext<"/blog/[slug]/capa.png">) {
  const p = getPost((await params).slug);
  if (!p) return new Response("Não encontrado", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#8C2A15", color: "#FAF6F0" }}>
        <div style={{ display: "flex", fontSize: 30 }}>{p.category}</div>
        <div style={{ display: "flex", fontSize: 68, lineHeight: 1.12, letterSpacing: -2 }}>{p.title}</div>
        <div style={{ display: "flex", fontSize: 30 }}>fornum.com.br</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
