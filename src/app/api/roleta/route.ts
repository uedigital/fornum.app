import { getStoreBySlug } from "@/lib/data";
import { playRoulette } from "@/lib/data/roulette";
import { getFlags, rouletteOf } from "@/lib/data/flags";
import { tooManyLookups } from "@/lib/geo";
import { fail } from "../pagamentos/shared";

/**
 * Roleta do cardápio. Público: o navegador manda só a loja, o telefone e se é para girar.
 * Qualquer outro campo (prêmio, fatia, chance) é ignorado.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { loja?: unknown; telefone?: unknown; acao?: unknown; canal?: unknown } | null;
  const store = await getStoreBySlug(typeof b?.loja === "string" ? b.loja : "");
  if (!store) return fail(404, "Loja não encontrada.");
  const phone = typeof b?.telefone === "string" ? b.telefone.replace(/\D/g, "") : "";
  if (phone.length < 10 || phone.length > 11) return fail(400, "Informe o WhatsApp com DDD.");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (await tooManyLookups(ip ? `roleta:${ip}` : null, 30)) return fail(429, "Muitas tentativas seguidas. Aguarde alguns minutos.");
  // QR da mesa nunca; QR do balcão só se o dono quiser
  if (b!.canal === "mesa" || (b!.canal === "balcao" && !rouletteOf(await getFlags(store.slug)).showOnCounter)) return fail(409, "A roleta não está disponível aqui.");
  return Response.json(await playRoulette(store.slug, phone, b!.acao === "girar"), { headers: { "Cache-Control": "no-store" } });
}
