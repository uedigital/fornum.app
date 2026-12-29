import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { flushConversions, TOKEN_KEY, type Platform } from "@/lib/data/conversions";
import { setSecret } from "@/lib/data/secrets";
import { ready } from "@/lib/db";
import { H_ROLE, isRole } from "@/lib/roles";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const admin = (req: NextRequest) => {
  const h = req.headers.get(H_ROLE);
  return (isRole(h) ? h : "admin") === "admin";
};

/** Guarda ou apaga o token de uma plataforma. O token nunca volta para a tela. */
export async function PUT(req: NextRequest) {
  if (!admin(req)) return bad(403, "Só o Administrador mexe nas integrações.");
  const b = (await req.json().catch(() => null)) as { plataforma?: Platform; token?: string | null } | null;
  if (!b || (b.plataforma !== "meta" && b.plataforma !== "tiktok")) return bad(400, "Plataforma inválida.");
  const token = typeof b.token === "string" ? b.token.trim() : null;
  if (token !== null && (token.length < 20 || token.length > 600 || /\s/.test(token))) return bad(400, "Esse token não parece completo. Copie de novo, sem espaços.");
  const store = await getCurrentStore();
  try {
    await setSecret(store.slug, TOKEN_KEY[b.plataforma], token);
  } catch {
    return bad(503, "Não deu para guardar o token agora. Tente de novo.");
  }
  return Response.json({ ok: true, configurado: token !== null });
}

/** Reenvia já o que está pendente desta loja. */
export async function POST(req: NextRequest) {
  if (!admin(req)) return bad(403, "Só o Administrador mexe nas integrações.");
  const store = await getCurrentStore();
  // as que deram erro (ex.: token trocado depois) voltam para a fila
  const sql = await ready();
  if (sql) {
    await sql`update conversion_events set status = 'pendente', attempts = 0, next_try_at = now() where store_slug = ${store.slug} and status = 'erro' and created_at > now() - interval '7 days'`;
    await sql`update conversion_events set next_try_at = now() where store_slug = ${store.slug} and status = 'pendente'`;
  }
  const r = await flushConversions(50, store.slug);
  return Response.json({ ok: true, ...r });
}
