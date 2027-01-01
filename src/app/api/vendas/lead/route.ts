import { after } from "next/server";
import { ensureLeadJob, flushLeads, saveLead } from "@/lib/data/leads";
import { tooManyLookups } from "@/lib/geo";
import { CONSENT_TEXT, MIN_MS, PEDIDOS_MES, PLANOS_INTERESSE, SISTEMAS } from "@/lib/vendas";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const text = (v: unknown, max = 80) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const oneOf = (v: unknown, list: readonly string[]) => (typeof v === "string" && list.includes(v) ? v : "");

/** Formulário público da página de vendas. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 4000) return bad(413, "Dados grandes demais.");
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return bad(400, "Não entendemos o envio. Recarregue a página.");
  }
  // campo isca preenchido: responde como sucesso, sem gravar
  if (b.site) return Response.json({ ok: true });
  if (typeof b.ms !== "number" || b.ms < MIN_MS) return bad(400, "Envio rápido demais. Confira os dados e toque em enviar de novo.");

  const nome = text(b.nome);
  let whatsapp = text(b.whatsapp, 30).replace(/\D/g, "");
  if (whatsapp.length > 11 && whatsapp.startsWith("55")) whatsapp = whatsapp.slice(2);
  const email = text(b.email, 120).toLowerCase();
  if (nome.length < 2) return bad(400, "Informe o seu nome.");
  if (!/^[1-9]{2}9?\d{8}$/.test(whatsapp)) return bad(400, "Informe o WhatsApp com DDD.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(400, "Confira o e-mail.");
  if (b.aceite !== true) return bad(400, "Marque o aceite para podermos entrar em contato.");

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (await tooManyLookups(ip ? `vendas:${ip}` : null, 5)) return bad(429, "Muitas tentativas seguidas. Aguarde alguns minutos.");

  const utm: Record<string, string> = {};
  const u = (b.utm ?? {}) as Record<string, unknown>;
  for (const k of ["source", "medium", "campaign", "content", "term", "click"]) if (text(u[k])) utm[k] = text(u[k]);

  const saved = await saveLead({
    nome, whatsapp, email,
    restaurante: text(b.restaurante, 120),
    cidade: text(b.cidade),
    sistemaAtual: oneOf(b.sistemaAtual, SISTEMAS),
    pedidosMes: oneOf(b.pedidosMes, PEDIDOS_MES),
    plano: oneOf(b.plano, PLANOS_INTERESSE),
    utm: Object.keys(utm).length ? utm : null,
    pagina: text(b.pagina, 200),
    consentimentoTexto: CONSENT_TEXT,
  });
  if (!saved) return bad(503, "Não conseguimos registrar agora. Tente de novo em alguns minutos.");
  // o CRM não segura a resposta: manda este e os que ficaram para trás
  after(async () => {
    try {
      await flushLeads(10);
      await ensureLeadJob();
    } catch (e) {
      console.error("[vendas] envio ao CRM", e);
    }
  });
  return Response.json({ ok: true });
}
