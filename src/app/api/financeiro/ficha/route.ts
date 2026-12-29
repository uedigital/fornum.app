import type { NextRequest } from "next/server";
import { FinanceError, saveRecipe, type RecipeLine } from "@/lib/data/finance";
import { adminOnly, bad } from "../shared";

/** Ficha técnica: quanto de cada insumo vai em um produto. */
export async function PUT(req: NextRequest) {
  const who = await adminOnly(req);
  if ("error" in who) return who.error;
  const b = (await req.json().catch(() => null)) as { productId?: string; lines?: RecipeLine[] } | null;
  if (!b?.productId || !Array.isArray(b.lines) || b.lines.length > 60) return bad(400, "Ficha inválida.");
  const lines = b.lines
    .map((l) => ({ key: String(l.key ?? ""), qty: Number(l.qty) }))
    .filter((l) => l.key && l.qty > 0 && l.qty < 1_000_000);
  try {
    await saveRecipe(who.store.slug, b.productId, lines, who.email);
  } catch (e) {
    return bad(400, e instanceof FinanceError ? e.message : "Não deu para salvar a ficha.");
  }
  return Response.json({ ok: true });
}
