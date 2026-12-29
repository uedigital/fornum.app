import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { ready } from "@/lib/db";
import { H_ROLE, isRole } from "@/lib/roles";

/** Oposição do cliente à medição de anúncios: os pedidos dele deixam de ir ao Meta e ao TikTok. Só o Administrador. */
export async function PATCH(req: NextRequest) {
  const h = req.headers.get(H_ROLE);
  if ((isRole(h) ? h : "admin") !== "admin") return Response.json({ erro: "Só o Administrador muda isso." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { id?: string; naoEnviar?: boolean } | null;
  if (!b || typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id) || typeof b.naoEnviar !== "boolean") return Response.json({ erro: "Dados inválidos." }, { status: 400 });
  const sql = await ready();
  if (!sql) return Response.json({ erro: "sem_banco" }, { status: 503 });
  const store = await getCurrentStore();
  const rows = await sql`update customers set ads_opt_out = ${b.naoEnviar}, updated_at = now() where id = ${b.id} and store_slug = ${store.slug} returning id`;
  if (!rows.length) return Response.json({ erro: "Cliente não encontrado." }, { status: 404 });
  // o que ainda estava na fila desse cliente não sai mais
  if (b.naoEnviar) await sql`update conversion_events e set status = 'descartado' from orders o where o.store_slug = e.store_slug and o.code = e.event_id and o.customer_id = ${b.id} and e.status = 'pendente'`;
  return Response.json({ ok: true });
}
