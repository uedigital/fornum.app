// Contatos da página de vendas do Fornum. Grava primeiro aqui e repassa ao CRM da Ué Digital;
// sem as variáveis UE_CRM_LEAD_URL/UE_CRM_TOKEN ou com o CRM fora, o contato fica "pendente" e é reenviado.
// Só no servidor.

import { timingSafeEqual } from "node:crypto";
import { ready } from "@/lib/db";
import { secretsPlace, systemSecret } from "@/lib/data/secrets";

export interface LeadInput {
  nome: string;
  whatsapp: string;
  email: string;
  restaurante: string;
  cidade: string;
  sistemaAtual: string;
  pedidosMes: string;
  plano: string;
  utm: Record<string, string> | null;
  pagina: string;
  consentimentoTexto: string;
}

export const crmOn = () => !!process.env.UE_CRM_LEAD_URL && !!process.env.UE_CRM_TOKEN;

export async function saveLead(l: LeadInput): Promise<boolean> {
  const sql = await ready();
  if (!sql) return false;
  await sql`
    insert into vendas_leads (nome, whatsapp, email, restaurante, cidade, sistema_atual, pedidos_mes, plano, utm, pagina, consentimento_texto)
    values (${l.nome}, ${l.whatsapp}, ${l.email}, ${l.restaurante}, ${l.cidade}, ${l.sistemaAtual}, ${l.pedidosMes}, ${l.plano},
      ${l.utm ? sql.json(l.utm) : null}, ${l.pagina}, ${l.consentimentoTexto})`;
  return true;
}

interface Row {
  id: string; nome: string; whatsapp: string; email: string; restaurante: string; cidade: string; sistema_atual: string; pedidos_mes: string; plano: string;
  utm: Record<string, string> | null; pagina: string; consentimento_em: Date; tentativas: number;
}

/** Envia os pendentes. `agora` (botão do painel) ignora a espera entre tentativas. */
export async function flushLeads(limit = 10, agora = false): Promise<{ enviados: number; falhas: number }> {
  const sql = await ready();
  const out = { enviados: 0, falhas: 0 };
  if (!sql || !crmOn()) return out;
  // reserva as linhas por 2 minutos: dois envios ao mesmo tempo não mandam o mesmo contato
  const rows = await sql<Row[]>`
    update vendas_leads set proxima_tentativa = now() + interval '2 minutes'
    where id in (
      select id from vendas_leads
      where status = 'pendente' and (proxima_tentativa <= now() or (${agora} and (tentativas = 0 or ultimo_erro is not null)))
      order by id limit ${limit} for update skip locked)
    returning *`;
  for (const r of rows) {
    let erro = "";
    try {
      const res = await fetch(process.env.UE_CRM_LEAD_URL!, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.UE_CRM_TOKEN}` },
        body: JSON.stringify({
          origem: "site-fornum", produto: "Fornum", nome: r.nome, whatsapp: r.whatsapp, email: r.email, restaurante: r.restaurante, cidade: r.cidade,
          sistemaAtual: r.sistema_atual, pedidosMes: r.pedidos_mes, planoInteresse: r.plano, utm: r.utm, pagina: r.pagina, consentimentoEm: r.consentimento_em.toISOString(),
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) erro = `CRM respondeu ${res.status}`;
    } catch (e) {
      erro = e instanceof Error ? e.message.slice(0, 160) : "erro de rede";
    }
    if (erro) {
      out.falhas++;
      // espera dobra a cada falha, no máximo 6 horas
      const min = Math.min(360, 2 ** Math.min(r.tentativas, 9));
      await sql`update vendas_leads set tentativas = tentativas + 1, ultimo_erro = ${erro}, proxima_tentativa = now() + make_interval(mins => ${min}) where id = ${r.id}`;
    } else {
      out.enviados++;
      await sql`update vendas_leads set status = 'enviado', tentativas = tentativas + 1, ultimo_erro = null, enviado_em = now() where id = ${r.id}`;
    }
  }
  return out;
}

export interface LeadRow { id: string; criadoEm: string; nome: string; whatsapp: string; restaurante: string; cidade: string; status: string; erro: string | null }

export async function listLeads(limit = 100): Promise<LeadRow[] | null> {
  const sql = await ready();
  if (!sql) return null;
  const rows = await sql<{ id: string; criado_em: Date; nome: string; whatsapp: string; restaurante: string; cidade: string; status: string; ultimo_erro: string | null }[]>`
    select id, criado_em, nome, whatsapp, restaurante, cidade, status, ultimo_erro from vendas_leads order by id desc limit ${limit}`;
  return rows.map((r) => ({ id: String(r.id), criadoEm: r.criado_em.toISOString(), nome: r.nome, whatsapp: r.whatsapp, restaurante: r.restaurante, cidade: r.cidade, status: r.status, erro: r.ultimo_erro }));
}

/** Reenvio pelo Supabase, como o das conversões: pg_cron chama o Fornum a cada 5 minutos, só se houver pendente. */
let jobOk = false;
export async function ensureLeadJob(): Promise<void> {
  if (jobOk || !crmOn()) return;
  const sql = await ready();
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (process.env.FORNUM_DOMAIN ? `www.${process.env.FORNUM_DOMAIN}` : null);
  if (!sql || process.env.VERCEL_ENV !== "production" || !host) return;
  if ((await secretsPlace()) !== "vault" || !(await systemSecret("cron_vendas"))) return;
  try {
    await sql`create extension if not exists pg_net`;
    await sql`create extension if not exists pg_cron`;
    const url = `https://${host}/api/vendas/reenviar`;
    const job = `select net.http_post(
        url := '${url.replace(/'/g, "")}',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fornum:_sistema:cron_vendas')),
        body := '{}'::jsonb)
      where exists (select 1 from public.vendas_leads where status = 'pendente' and proxima_tentativa <= now())`;
    await sql`select cron.schedule('fornum-vendas', '*/5 * * * *', ${job})`;
    jobOk = true;
  } catch (e) {
    console.error("[vendas] pg_cron", e);
  }
}

export async function leadCronAllowed(auth: string | null): Promise<boolean> {
  if (!auth?.startsWith("Bearer ")) return false;
  const secret = await systemSecret("cron_vendas");
  if (!secret) return false;
  const a = Buffer.from(auth.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
