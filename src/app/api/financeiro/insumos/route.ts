import type { NextRequest } from "next/server";
import { setIngredient, type BaseUnit } from "@/lib/data/finance";
import { adminOnly, bad } from "../shared";

/** A loja corrige o nome do insumo ou quanto vem em cada embalagem. */
export async function PUT(req: NextRequest) {
  const who = await adminOnly(req);
  if ("error" in who) return who.error;
  const b = (await req.json().catch(() => null)) as { key?: string; name?: string; contentQty?: number; baseUnit?: BaseUnit } | null;
  const qty = Number(b?.contentQty);
  if (!b?.key || !String(b.name ?? "").trim() || !(qty > 0) || !["g", "ml", "un"].includes(String(b.baseUnit))) return bad(400, "Informe o nome e quanto vem em cada embalagem.");
  await setIngredient(who.store.slug, b.key, { name: String(b.name).trim().slice(0, 120), contentQty: qty, baseUnit: b.baseUnit! });
  return Response.json({ ok: true });
}
