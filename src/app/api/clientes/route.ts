import { getStoreBySlug, upsertCustomerSignup } from "@/lib/data";
import { optInText } from "@/lib/consent";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const fail = (status: number, erro: string) => Response.json({ erro }, { status });

/** Cadastro do cliente feito no cardápio: entra na base de clientes da loja. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.loja !== "string") return fail(400, "Cadastro incompleto.");
  const store = await getStoreBySlug(b.loja);
  if (!store) return fail(404, "Loja não encontrada.");
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const firstName = str(b.firstName, 60);
  const lastName = str(b.lastName, 60);
  const phone = str(b.phone, 20).replace(/\D/g, "");
  const email = str(b.email, 128).toLowerCase();
  if (firstName.length < 2 || lastName.length < 2) return fail(400, "Informe nome e sobrenome.");
  if (phone.length < 10 || phone.length > 11) return fail(400, "WhatsApp inválido.");
  if (!EMAIL.test(email)) return fail(400, "E-mail inválido.");
  const customer = await upsertCustomerSignup(store.slug, { firstName, lastName, phone, email, marketingOptIn: b.marketingOptIn === true }, optInText(store.name));
  return Response.json({ ok: true, id: customer?.id });
}
