// Conversas, registros de execução e números do atendente. Só no servidor.

import { ready } from "@/lib/db";
import { SERVICE_FREE_PER_MONTH, SERVICE_USD } from "@/lib/whatsapp/types";

export interface Mensagem {
  de: "cliente" | "agente" | "loja";
  texto: string;
  em?: number;
}

export type Canal = "whatsapp" | "simulador";

export interface Conversa {
  id: number;
  canal: Canal;
  waId: string;
  nome: string;
  precisa: boolean;
  motivo: string | null;
  pausada: boolean;
  ultimaEm: string;
  previa: string;
}

export interface MensagemGravada {
  id: number;
  de: Mensagem["de"];
  texto: string;
  ferramentas: { nome: string; entrada: unknown; resultado: unknown }[] | null;
  em: string;
}

export const GUARDA_DIAS = 90;

export async function limparAntigos() {
  const sql = await ready();
  if (!sql) return;
  const corte = new Date(Date.now() - GUARDA_DIAS * 86_400_000);
  await sql`delete from atendente_execucoes where criada_em < ${corte}`;
  await sql`delete from atendente_sacolas where criada_em < ${corte}`;
  await sql`delete from atendente_mensagens where criada_em < ${corte}`;
  await sql`delete from atendente_conversas where ultima_em < ${corte}`;
}

export async function abrirConversa(slug: string, canal: Canal, waId: string, nome: string) {
  const sql = (await ready())!;
  const [r] = await sql<{ id: number; pausada: boolean; precisa: boolean }[]>`
    insert into atendente_conversas (store_slug, canal, wa_id, nome) values (${slug}, ${canal}, ${waId}, ${nome})
    on conflict (store_slug, canal, wa_id) do update set ultima_em = now(), nome = case when excluded.nome = '' then atendente_conversas.nome else excluded.nome end
    returning id::int as id, coalesce(pausada_ate > now(), false) as pausada, precisa_atendimento as precisa`;
  return r;
}

export async function gravarMensagem(conversaId: number, de: Mensagem["de"], texto: string, ferramentas?: unknown) {
  const sql = (await ready())!;
  await sql`insert into atendente_mensagens (conversa_id, de, texto, ferramentas) values (${conversaId}, ${de}, ${texto}, ${ferramentas ? sql.json(ferramentas as never) : null})`;
}

/** Já houve resposta do atendente hoje (horário de Brasília)? Senão, ele se apresenta. */
export async function falouHoje(conversaId: number) {
  const sql = (await ready())!;
  const [r] = await sql`
    select 1 from atendente_mensagens where conversa_id = ${conversaId} and de = 'agente'
      and (criada_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date limit 1`;
  return !!r;
}

export async function execucoesHoje(conversaId: number) {
  const sql = (await ready())!;
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from atendente_execucoes where conversa_id = ${conversaId} and criada_em > now() - interval '24 hours'`;
  return r.n;
}

export async function marcarHandoff(conversaId: number, motivo: string) {
  const sql = (await ready())!;
  await sql`update atendente_conversas set precisa_atendimento = true, handoff_motivo = ${motivo}, handoff_em = now() where id = ${conversaId}`;
}

export async function resolverConversa(slug: string, id: number) {
  const sql = (await ready())!;
  await sql`update atendente_conversas set precisa_atendimento = false where id = ${id} and store_slug = ${slug}`;
}

export async function temConversa(slug: string, waId: string) {
  const sql = await ready();
  if (!sql) return false;
  const [r] = await sql`select 1 from atendente_conversas where store_slug = ${slug} and canal = 'whatsapp' and wa_id = ${waId}`;
  return !!r;
}

/** "Marcar como resolvida" a partir do quadro, onde a conversa é conhecida pelo número. */
export async function resolverPorNumero(slug: string, waId: string) {
  const sql = (await ready())!;
  await sql`update atendente_conversas set precisa_atendimento = false where store_slug = ${slug} and canal = 'whatsapp' and wa_id = ${waId}`;
}

export async function estaPausada(slug: string, waId: string, canal: Canal = "whatsapp") {
  const sql = await ready();
  if (!sql) return false;
  const [r] = await sql`select 1 from atendente_conversas where store_slug = ${slug} and canal = ${canal} and wa_id = ${waId} and pausada_ate > now()`;
  return !!r;
}

/** Alguém da loja respondeu (pelo Fornum ou pelo celular): o atendente fica quieto por `horas`. */
export async function pausar(slug: string, waId: string, horas: number, texto?: string) {
  const sql = await ready();
  if (!sql) return;
  const c = await abrirConversa(slug, "whatsapp", waId, "");
  await sql`update atendente_conversas set pausada_ate = now() + make_interval(mins => ${Math.round(horas * 60)}), precisa_atendimento = false where id = ${c.id}`;
  if (texto) await gravarMensagem(c.id, "loja", texto.slice(0, 4000));
}

/** Mensagens recentes de uma conversa, no formato de `historico`. */
export async function historicoDaConversa(slug: string, waId: string, canal: Canal = "whatsapp"): Promise<Mensagem[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ de: Mensagem["de"]; texto: string; criada_em: Date }[]>`
    select m.de, m.texto, m.criada_em from atendente_mensagens m join atendente_conversas c on c.id = m.conversa_id
    where c.store_slug = ${slug} and c.canal = ${canal} and c.wa_id = ${waId}
    order by m.id desc limit 20`;
  return rows.reverse().map((r) => ({ de: r.de, texto: r.texto, em: r.criada_em.getTime() }));
}

export async function listarConversas(slug: string, busca: string, soPrecisa: boolean): Promise<Conversa[]> {
  const sql = await ready();
  if (!sql) return [];
  const q = busca.trim() ? `%${busca.trim().replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await sql<{ id: number; canal: Canal; wa_id: string; nome: string; precisa_atendimento: boolean; handoff_motivo: string | null; pausada: boolean; ultima_em: Date; previa: string | null }[]>`
    select c.id::int as id, c.canal, c.wa_id, c.nome, c.precisa_atendimento, c.handoff_motivo, coalesce(c.pausada_ate > now(), false) as pausada, c.ultima_em,
      (select texto from atendente_mensagens m where m.conversa_id = c.id order by m.id desc limit 1) as previa
    from atendente_conversas c
    where c.store_slug = ${slug}
      ${soPrecisa ? sql`and c.precisa_atendimento` : sql``}
      ${q ? sql`and (c.nome ilike ${q} or c.wa_id ilike ${q} or exists (select 1 from atendente_mensagens m where m.conversa_id = c.id and m.texto ilike ${q}))` : sql``}
    order by c.precisa_atendimento desc, c.ultima_em desc limit 100`;
  return rows.map((r) => ({ id: r.id, canal: r.canal, waId: r.wa_id, nome: r.nome, precisa: r.precisa_atendimento, motivo: r.handoff_motivo, pausada: r.pausada, ultimaEm: r.ultima_em.toISOString(), previa: (r.previa ?? "").slice(0, 120) }));
}

export async function mensagensDe(slug: string, conversaId: number): Promise<MensagemGravada[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ id: number; de: Mensagem["de"]; texto: string; ferramentas: MensagemGravada["ferramentas"]; criada_em: Date }[]>`
    select m.id::int as id, m.de, m.texto, m.ferramentas, m.criada_em from atendente_mensagens m join atendente_conversas c on c.id = m.conversa_id
    where c.store_slug = ${slug} and c.id = ${conversaId} order by m.id limit 500`;
  return rows.map((r) => ({ id: r.id, de: r.de, texto: r.texto, ferramentas: r.ferramentas, em: r.criada_em.toISOString() }));
}

/** Uma resposta do atendente e a pergunta do cliente que veio antes dela. */
export async function parDaResposta(slug: string, mensagemId: number) {
  const sql = await ready();
  if (!sql) return null;
  const [a] = await sql<{ conversa_id: string; texto: string }[]>`
    select m.conversa_id, m.texto from atendente_mensagens m join atendente_conversas c on c.id = m.conversa_id
    where m.id = ${mensagemId} and m.de = 'agente' and c.store_slug = ${slug}`;
  if (!a) return null;
  const [q] = await sql<{ texto: string }[]>`select texto from atendente_mensagens where conversa_id = ${a.conversa_id} and id < ${mensagemId} and de = 'cliente' order by id desc limit 1`;
  return q ? { cliente: q.texto, resposta: a.texto } : null;
}

export interface Numeros {
  conversas: number;
  passadas: number;
  links: number;
  pedidos: number;
  custoUsd: number;
  testes: number;
  /** mensagens do atendente no mês, quantas passaram da franquia da Meta e o custo estimado delas */
  wa: { enviadas: number; acima: number; custoUsd: number };
}

/** Números do mês (horário de Brasília). Os testes do simulador só entram no custo. */
export async function numeros(slug: string): Promise<Numeros> {
  const sql = await ready();
  if (!sql) return { conversas: 0, passadas: 0, links: 0, pedidos: 0, custoUsd: 0, testes: 0, wa: { enviadas: 0, acima: 0, custoUsd: 0 } };
  const [{ mes }] = await sql<{ mes: Date }[]>`select date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' as mes`;
  const [r] = await sql<{ conversas: number; passadas: number; links: number; pedidos: number; custo: string; testes: number }[]>`
    select
      (select count(*)::int from atendente_conversas where store_slug = ${slug} and canal = 'whatsapp' and ultima_em >= ${mes}) as conversas,
      (select count(*)::int from atendente_conversas where store_slug = ${slug} and canal = 'whatsapp' and handoff_em >= ${mes}) as passadas,
      (select count(*)::int from atendente_sacolas where store_slug = ${slug} and canal = 'whatsapp' and criada_em >= ${mes}) as links,
      (select count(*)::int from orders where store_slug = ${slug} and created_at >= ${mes} and utm->>'medium' = 'atendente' and utm->>'campaign' = 'sacola'
         and payment_status in ('aprovado', 'na_entrega') and status <> 'cancelado') as pedidos,
      (select coalesce(sum(custo_usd), 0)::text from atendente_execucoes where store_slug = ${slug} and criada_em >= ${mes}) as custo,
      (select count(*)::int from atendente_conversas where store_slug = ${slug} and canal = 'simulador' and ultima_em >= ${mes}) as testes`;
  // a franquia é por número e vale para toda resposta na conversa enviada pelo Fornum (modelos e o app do celular não entram)
  const [w] = await sql<{ atendente: number; todas: number }[]>`
    select count(*) filter (where source = 'atendente')::int as atendente, count(*)::int as todas from wa_messages
    where store_slug = ${slug} and direction = 'out' and source in ('atendente', 'fornum') and type = 'text' and coalesce(status, '') <> 'failed' and at >= ${mes}`;
  const acima = Math.min(w.atendente, Math.max(0, w.todas - SERVICE_FREE_PER_MONTH));
  return {
    conversas: r.conversas, passadas: r.passadas, links: r.links, pedidos: r.pedidos, custoUsd: Number(r.custo), testes: r.testes,
    wa: { enviadas: w.atendente, acima, custoUsd: acima * SERVICE_USD },
  };
}

export async function registrarExecucao(e: {
  slug: string; conversaId: number; entrada: string; saida: unknown; ferramentas: unknown; modelo: string;
  input: number; output: number; cacheRead: number; cacheWrite: number; custoUsd: number; erro: string | null;
}) {
  const sql = (await ready())!;
  await sql`
    insert into atendente_execucoes (store_slug, conversa_id, entrada, saida, ferramentas, modelo, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, custo_usd, erro)
    values (${e.slug}, ${e.conversaId}, ${e.entrada}, ${sql.json(e.saida as never)}, ${sql.json(e.ferramentas as never)}, ${e.modelo}, ${e.input}, ${e.output}, ${e.cacheRead}, ${e.cacheWrite}, ${e.custoUsd}, ${e.erro})`;
}
