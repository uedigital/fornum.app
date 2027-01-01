import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { listCouriers } from "@/lib/data/couriers";
import { setOrderStatus } from "@/lib/data/orders";
import { APP_NAME } from "@/lib/delivery-apps/apps";
import { marketOf } from "@/lib/ifood/info";
import type { OrderStatus } from "@/lib/types";
import { can, H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { fail } from "../../pagamentos/shared";

const STATUS: OrderStatus[] = ["analise", "preparo", "pronto", "entrega", "finalizado", "cancelado"];

/** O kanban grava a mudança de coluna. */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/pedidos/[codigo]">) {
  const { codigo } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { loja?: string; status?: OrderStatus; motoboy?: string | null } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  if (!b?.status || !STATUS.includes(b.status)) return fail(400, "Status inválido.");
  // o proxy grava o nível; sem login configurado (local) vale como Administrador
  const role = req.headers.get(H_ROLE);
  if (isRole(role) && !can.setOrderStatus(role, b.status)) return fail(403, "A Cozinha só marca pronto ou volta para o preparo.");
  // pedido de app de delivery: a mudança passa por /api/pedidos/<app>, que avisa o app
  const app = await marketOf(store.slug, codigo);
  if (app) return fail(409, `Pedido do ${APP_NAME[app]}: use os botões do próprio pedido.`);
  // saindo para entrega: com um motoboy real da equipe (o de exemplo não recebe pedido real) ou sem motoboy
  let courierId: string | null = null;
  if (b.status === "entrega" && b.motoboy) {
    const c = (await listCouriers(store.slug)).find((x) => x.id === b.motoboy && !x.example);
    if (!c) return fail(400, "Escolha um motoboy cadastrado da equipe.");
    courierId = c.id;
  }
  const ok = await setOrderStatus(store.slug, codigo, b.status, courierId, undefined, req.headers.get(H_EMAIL));
  return ok ? Response.json({ ok: true }) : fail(404, "Pedido não encontrado.");
}
