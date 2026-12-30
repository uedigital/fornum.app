import { getStoreBySlug } from "@/lib/data";
import { getFlags } from "@/lib/data/flags";
import { cartFacts, quoteBenefits } from "@/lib/data/loyalty";
import { loadMenu } from "@/lib/data/menu";
import { checkDraft } from "@/lib/data/orders";
import { tooManyLookups } from "@/lib/geo";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { fail } from "../../pagamentos/shared";

/**
 * O que o pagamento mostra: saldo de cashback e prêmio da roleta do telefone, com o total.
 * Público e sem reserva; no envio do pedido o servidor refaz tudo.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { loja?: string; telefone?: unknown; pedido?: unknown; usarCashback?: unknown; metodo?: unknown } | null;
  const store = await getStoreBySlug(typeof b?.loja === "string" ? b.loja : "");
  if (!store) return fail(404, "Loja não encontrada.");
  const phone = typeof b?.telefone === "string" ? b.telefone.replace(/\D/g, "") : "";
  if (phone.length < 10 || phone.length > 11) return fail(400, "Informe o WhatsApp com DDD.");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (await tooManyLookups(ip ? `fid:${ip}` : null, 150)) return fail(429, "Muitas consultas seguidas. Aguarde alguns minutos.");
  const [menu, { delivery }] = await Promise.all([loadMenu(store.slug), getFlags(store.slug)]);
  const order = checkDraft(b!.pedido, menu, delivery);
  if (typeof order === "string") return fail(400, order);
  const benefits = await quoteBenefits(store.slug, phone, {
    ...cartFacts(b!.pedido, menu),
    categoryNames: Object.fromEntries(menu.categories.map((c) => [c.id, c.name])),
    subtotalCents: order.subtotalCents,
    feeCents: order.feeCents,
    method: typeof b!.metodo === "string" ? b!.metodo : "",
    onlinePay: onlinePayOn(store),
    useCashback: b!.usarCashback === true,
  });
  return Response.json(benefits ?? {}, { headers: { "Cache-Control": "no-store" } });
}
