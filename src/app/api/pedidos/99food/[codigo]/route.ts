import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { odBoardAction } from "@/lib/delivery-apps/actions";
import { OdError } from "@/lib/delivery-apps/client";
import { ActionError, TARGET, type BoardAction } from "@/lib/ifood/actions";
import { can, H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { fail } from "../../../pagamentos/shared";

/** Botões do quadro e da cozinha num pedido da 99Food (protegida pelo proxy). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/pedidos/99food/[codigo]">) {
  const { codigo } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { loja?: string; acao?: BoardAction; motoboy?: string; cancelamento?: string } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  if (!b?.acao || !Object.hasOwn(TARGET, b.acao)) return fail(400, "Ação inválida.");
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && !can.setOrderStatus(role, TARGET[b.acao])) return fail(403, "A Cozinha só marca pronto ou volta para o preparo.");
  try {
    return Response.json({ ok: true, ...(await odBoardAction("99food", store.slug, codigo, b.acao, { ...b, por: req.headers.get(H_EMAIL) ?? "painel" })) });
  } catch (e) {
    if (e instanceof ActionError) return fail(e.status, e.message);
    if (e instanceof OdError) return fail(502, e.message);
    console.error("[99food] ação", e);
    return fail(500, "Não deu para falar com a 99Food. Tente de novo.");
  }
}
