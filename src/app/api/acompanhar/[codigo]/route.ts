import { connection, type NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { getTracking, type Tracking } from "@/lib/data/orders";
import { db } from "@/lib/db";

const notFound = () => Response.json({ erro: "Pedido não encontrado." }, { status: 404 });

/**
 * O pedido para a tela do cliente. Aberta: os dados pessoais só saem com a chave do link,
 * que vem no cabeçalho (não fica no endereço nem nos registros do servidor).
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/acompanhar/[codigo]">) {
  await connection();
  const { codigo } = await ctx.params;
  const store = await getStoreBySlug(req.nextUrl.searchParams.get("loja") ?? "");
  if (!store || !/^[A-Za-z0-9-]{1,20}$/.test(codigo)) return notFound();
  // desenvolvimento sem banco: um pedido de exemplo, nunca em produção
  const t = !db() && process.env.VERCEL_ENV !== "production" ? sample(codigo) : await getTracking(store.slug, codigo, req.headers.get("x-pedido-chave") ?? "");
  if (!t) return notFound();
  return Response.json(t, { headers: { "Cache-Control": "no-store" } });
}

function sample(code: string): Tracking {
  const at = new Date().toISOString();
  return {
    code, status: "preparo", type: "delivery", payment: "na_entrega", method: "maquininha",
    createdAt: at, steps: [{ status: "preparo", at }], scheduledFor: null, etaMin: 60,
    items: [{ qty: 1, name: "Pizza de exemplo", totalCents: 5990 }],
    subtotalCents: 5990, feeCents: 700, discountCents: 0, totalCents: 6690, changeForCents: null,
    address: "Rua Exemplo, 1200", owner: true,
  };
}
