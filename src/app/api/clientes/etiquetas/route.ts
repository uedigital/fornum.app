import type { NextRequest } from "next/server";
import { cleanTag, reservedTag } from "@/lib/customer-tags";
import { getCurrentStore } from "@/lib/data";
import { tagCustomers } from "@/lib/data/customer-tags";
import { getEmail, getRole } from "@/lib/role-header";
import { fail } from "../../pagamentos/shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Aplicar ou tirar etiqueta dos clientes selecionados: só o Administrador. */
export async function POST(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador mexe nas etiquetas.");
  const b = (await req.json().catch(() => null)) as { ids?: unknown; etiqueta?: unknown; remover?: unknown } | null;
  const ids = Array.isArray(b?.ids) ? b.ids.filter((i): i is string => typeof i === "string" && UUID.test(i)) : [];
  const tag = cleanTag(b?.etiqueta);
  const remove = b?.remover === true;
  if (!ids.length) return fail(400, "Selecione pelo menos um cliente.");
  if (!tag) return fail(400, "Escreva o nome da etiqueta.");
  if (!remove && reservedTag(tag)) return fail(400, "Nomes que começam com “Brendi:” são da importação. Use outro.");
  const total = await tagCustomers((await getCurrentStore()).slug, ids, tag, remove, await getEmail());
  return total === null ? fail(503, "Banco de dados não configurado.") : Response.json({ total });
}
