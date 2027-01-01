import type { NextRequest } from "next/server";
import { getMenu, getStoreBySlug, storeOfSub } from "@/lib/data";
import { addressLine, getFlags } from "@/lib/data/flags";
import { money } from "@/lib/money";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { menuUrl } from "@/lib/store-url";
import { subdomainOf } from "@/lib/subdomain";
import { PRECO, SITE } from "@/lib/vendas";

const SOBRE = `# Fornum

> Cardápio digital próprio e sistema de gestão para pizzarias e restaurantes, com mensalidade fixa e sem comissão do Fornum por pedido.

- Lançamento: R$ ${PRECO.lancamento} por mês durante 1 ano para os ${PRECO.vagas} primeiros clientes. Preço original: R$ ${PRECO.cheio} por mês.
- Recursos: cardápio online com link e QR, quadro de pedidos, cozinha (KDS), entrega por km, motoboys, caixa, financeiro, WhatsApp oficial, atendente com IA, cashback, roleta de prêmios e iFood.

## Páginas

- [Fornum](${SITE}/): recursos, preço e contato
- [Política de privacidade](${SITE}/privacidade)
- [Termos de uso](${SITE}/termos)
`;

/**
 * llms.txt no subdomínio da loja: resumo em texto simples para assistentes de IA
 * (o que a loja vende, onde fica, como pedir e o cardápio com preços). Só dados cadastrados.
 */
export async function GET(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const origin = `${req.headers.get("x-forwarded-proto") ?? "https"}://${req.headers.get("host")}`;
  const base = (process.env.FORNUM_DOMAIN ?? "").toLowerCase();
  const sub = base && host.endsWith(`.${base}`) ? host.slice(0, -(base.length + 1)) : req.nextUrl.searchParams.get("loja");
  const store = sub ? await getStoreBySlug(await storeOfSub(sub)) : null;
  if (!store) return new Response(SOBRE, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const [menu, flags] = await Promise.all([getMenu(store.slug), getFlags(store.slug)]);
  const where = flags.address ? addressLine(flags.address) : store.address;
  const lines = [`# ${store.name}`, "", `> Pizzaria em ${flags.address?.city ?? store.city}. Pedidos pelo cardápio digital, com entrega ou retirada.`, "", `- Cardápio e pedidos: ${menuUrl(store.slug, subdomainOf(store.slug, flags), origin)}`, `- Endereço: ${where}`];
  if (store.whatsapp) lines.push(`- WhatsApp: ${store.whatsapp}`);
  lines.push(`- Pagamento: ${onlinePayOn(store) ? "Pix ou cartão de crédito pelo cardápio; " : ""}maquininha ou dinheiro na entrega ou na retirada.`, "", "## Cardápio");
  for (const c of menu.categories.filter((x) => x.visible !== false)) {
    const items = menu.products.filter((p) => p.categoryId === c.id && p.available);
    if (!items.length) continue;
    lines.push("", `### ${c.name}`);
    for (const p of items) lines.push(`- ${p.name}: ${money(p.promoPriceCents ?? p.priceCents)}${p.description ? `. ${p.description}` : ""}`);
  }
  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
