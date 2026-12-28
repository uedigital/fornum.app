import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { invalidMenu, loadMenu, onlyAvailability, saveMenu } from "@/lib/data/menu";
import type { MenuDoc } from "@/lib/menu-price";
import { can, H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { fail } from "../pagamentos/shared";

/**
 * O painel grava o cardápio inteiro. Administrador muda tudo; Gerente só
 * esgota ou volta itens (o resto do que ele mandar é ignorado). O proxy
 * barra quem não entrou e a Cozinha.
 */
export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { loja?: string; cardapio?: MenuDoc } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  const problem = invalidMenu(b?.cardapio);
  if (problem) return fail(400, problem);
  const header = req.headers.get(H_ROLE);
  // sem login configurado (só local) vale como Administrador
  const role = isRole(header) ? header : "admin";
  if (!can.toggleAvailability(role)) return fail(403, "Sem permissão para mudar o cardápio.");
  const next = can.editPrices(role) ? b!.cardapio! : onlyAvailability(await loadMenu(store.slug), b!.cardapio!);
  await saveMenu(store.slug, next, req.headers.get(H_EMAIL));
  return Response.json({ ok: true, cardapio: next });
}
