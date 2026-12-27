import { getStoreBySlug } from "@/lib/data";
import { saveCustomer } from "@/lib/data/orders";
import { optInText } from "@/lib/consent";
import { fail, readCustomer } from "../pagamentos/shared";

/** Cadastro do cliente feito no cardápio: entra na base de clientes da loja. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.loja !== "string") return fail(400, "Cadastro incompleto.");
  const store = await getStoreBySlug(b.loja);
  if (!store) return fail(404, "Loja não encontrada.");
  const c = readCustomer(b);
  if (!c) return fail(400, "Confira nome, sobrenome, WhatsApp e e-mail.");
  const id = await saveCustomer(store.slug, c, optInText(store.name));
  return Response.json({ ok: true, id });
}
