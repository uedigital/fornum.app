import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { getFlags, setFlags } from "@/lib/data/flags";
import { ready } from "@/lib/db";
import { getRole } from "@/lib/role-header";
import { atendenteDe, MAX_EXEMPLOS, MAX_RESPOSTAS, type AtendenteConfig, type Resposta } from "@/lib/atendente/config";
import * as dados from "@/lib/atendente/dados";
import { responderMensagem, temChave } from "@/lib/atendente/motor";

// o simulador espera o modelo e as ferramentas
export const maxDuration = 60;

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Histórico: Administrador e Gerente. */
export async function GET(req: NextRequest) {
  const role = await getRole();
  if (role === "cozinha") return bad(403, "Sem acesso ao atendente.");
  if (!(await ready())) return bad(503, "Sem banco de dados ligado.");
  const store = await getCurrentStore();
  const q = req.nextUrl.searchParams;
  const conversa = Number(q.get("conversa"));
  if (conversa) return Response.json({ mensagens: await dados.mensagensDe(store.slug, conversa) });
  return Response.json({ conversas: await dados.listarConversas(store.slug, txt(q.get("busca"), 80), q.get("precisa") === "1") });
}

/** Ajustes e respostas típicas: só o Administrador. */
export async function PUT(req: NextRequest) {
  if ((await getRole()) !== "admin") return bad(403, "Só o Administrador mexe no atendente.");
  const b = (await req.json().catch(() => null)) as { config?: Partial<AtendenteConfig>; respostas?: Resposta[] } | null;
  if (!b) return bad(400, "Dados inválidos.");
  const store = await getCurrentStore();
  const atual = (await getFlags(store.slug)).atendente ?? {};
  const novo = { ...atual };
  if (b.config) {
    const c = b.config;
    const horas = Number(c.silencioHoras);
    if (!(horas >= 0 && horas <= 72)) return bad(400, "O silêncio vai de 0 a 72 horas.");
    Object.assign(novo, {
      ligado: c.ligado === true,
      quando: c.quando === "aberta" ? "aberta" : "sempre",
      silencioHoras: horas,
      tom: c.tom === "formal" ? "formal" : "descontraido",
      emojis: c.emojis === true,
      boasVindas: txt(c.boasVindas, 300),
    } satisfies AtendenteConfig);
  }
  if (b.respostas) {
    if (!Array.isArray(b.respostas) || b.respostas.length > MAX_RESPOSTAS) return bad(400, `Use até ${MAX_RESPOSTAS} respostas típicas.`);
    const lista = b.respostas.map((r) => ({ id: txt(r?.id, 40) || crypto.randomUUID(), pergunta: txt(r?.pergunta, 200), resposta: txt(r?.resposta, 800) }));
    if (lista.some((r) => r.resposta && !r.pergunta)) return bad(400, "Toda resposta precisa de uma pergunta.");
    novo.respostas = lista.filter((r) => r.pergunta);
  }
  await setFlags(store.slug, { atendente: novo });
  return Response.json({ ok: true, ...atendenteDe(novo) });
}

export async function POST(req: NextRequest) {
  const role = await getRole();
  if (role === "cozinha") return bad(403, "Sem acesso ao atendente.");
  if (!(await ready())) return bad(503, "Sem banco de dados ligado.");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const store = await getCurrentStore();
  if (b?.acao === "resolver") {
    await dados.resolverConversa(store.slug, Number(b.conversa) || 0);
    return Response.json({ ok: true });
  }
  if (role !== "admin") return bad(403, "Só o Administrador mexe no atendente.");

  if (b?.acao === "simular") {
    if (!temChave()) return bad(409, "O atendente está desligado: falta a chave ANTHROPIC_API_KEY no servidor.");
    const waId = txt(b.conversa, 40);
    const texto = txt(b.texto, 1500);
    if (!/^sim-[a-z0-9]{4,30}$/.test(waId) || !texto) return bad(400, "Escreva uma mensagem.");
    const fone = txt(b.telefone, 30).replace(/\D/g, "");
    const origem = `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("host")}`;
    const historico = await dados.historicoDaConversa(store.slug, waId, "simulador");
    const saida = await responderMensagem(
      { storeSlug: store.slug, contato: { waId, nome: "Teste" }, historico, texto },
      { canal: "simulador", origem, telefoneTeste: fone.length === 10 || fone.length === 11 ? `55${fone}` : "" },
    );
    const conversa = (await dados.listarConversas(store.slug, waId, false)).find((c) => c.waId === waId);
    return Response.json({ ...saida, historico: conversa ? await dados.mensagensDe(store.slug, conversa.id) : [] });
  }

  const atual = (await getFlags(store.slug)).atendente ?? {};
  const { exemplos, respostas } = atendenteDe(atual);
  if (b?.acao === "removerExemplo") {
    const lista = exemplos.filter((e) => e.id !== b.id);
    await setFlags(store.slug, { atendente: { ...atual, exemplos: lista } });
    return Response.json({ ok: true, exemplos: lista });
  }
  if (b?.acao === "exemplo" || b?.acao === "corrigir") {
    const par = await dados.parDaResposta(store.slug, Number(b.mensagemId) || 0);
    if (!par) return bad(404, "Não achei a pergunta do cliente para essa resposta.");
    if (b.acao === "exemplo") {
      const id = Number(b.mensagemId);
      // o mais novo entra, o mais antigo sai: o prompt não cresce sem limite
      const lista = [...exemplos.filter((e) => e.mensagemId !== id), { id: crypto.randomUUID(), mensagemId: id, cliente: par.cliente.slice(0, 500), resposta: par.resposta.slice(0, 800) }].slice(-MAX_EXEMPLOS);
      await setFlags(store.slug, { atendente: { ...atual, exemplos: lista } });
      return Response.json({ ok: true, exemplos: lista });
    }
    const certa = txt(b.resposta, 800);
    const pergunta = txt(b.pergunta, 200) || par.cliente.slice(0, 200);
    if (!certa) return bad(400, "Escreva a resposta certa.");
    const lista = [...respostas.filter((r) => r.pergunta !== pergunta), { id: crypto.randomUUID(), pergunta, resposta: certa }];
    if (lista.length > MAX_RESPOSTAS) return bad(400, "A lista de respostas típicas está cheia. Apague uma antes.");
    // a resposta errada deixa de ser exemplo
    const semErro = exemplos.filter((e) => e.mensagemId !== Number(b.mensagemId));
    await setFlags(store.slug, { atendente: { ...atual, respostas: lista, exemplos: semErro } });
    return Response.json({ ok: true, respostas: lista, exemplos: semErro });
  }
  return bad(400, "Ação desconhecida.");
}
