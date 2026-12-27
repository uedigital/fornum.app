import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { setOrderStatus } from "@/lib/data/orders";
import type { OrderStatus } from "@/lib/types";
import { can, H_ROLE, isRole } from "@/lib/roles";
import { fail } from "../../pagamentos/shared";

const STATUS: OrderStatus[] = ["analise", "preparo", "pronto", "entrega", "finalizado", "cancelado"];

/** O kanban grava a mudança de coluna. */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/pedidos/[codigo]">) {
  const { codigo } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { loja?: string; status?: OrderStatus } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  if (!b?.status || !STATUS.includes(b.status)) return fail(400, "Status inválido.");
  // o proxy grava o nível; sem login configurado (local) vale como Administrador
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && !can.setOrderStatus(role, b.status)) return fail(403, "A Cozinha só marca pronto ou volta para o preparo.");
  const ok = await setOrderStatus(store.slug, codigo, b.status);
  return ok ? Response.json({ ok: true }) : fail(404, "Pedido não encontrado.");
}
