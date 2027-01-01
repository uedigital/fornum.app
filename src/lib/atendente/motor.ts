// Motor do atendente: recebe a mensagem do cliente, conversa com o modelo usando as ferramentas
// e devolve as mensagens para enviar. Não envia nada pelo WhatsApp. Só no servidor.

import Anthropic from "@anthropic-ai/sdk";
import { getStoreBySlug } from "@/lib/data";
import { getFlags } from "@/lib/data/flags";
import { storeClock } from "@/lib/data/schedule";
import { ready } from "@/lib/db";
import { hoursConfigured, WEEKDAYS, whenLabel } from "@/lib/hours";
import { atendenteDe } from "./config";
import * as dados from "./dados";
import type { Canal, Mensagem } from "./dados";
import { FERRAMENTAS, usar, type Contexto } from "./ferramentas";
import { linksDaLoja, origemPadrao } from "./links";
import { subdomainOf } from "@/lib/subdomain";
import { promptFixo } from "./prompt";
import { emMensagens, tirarCartao } from "./texto";
import { onlinePayOn } from "@/lib/payments/mercadopago";

export interface Entrada {
  storeSlug: string;
  contato: { waId: string; nome: string };
  /** mensagens anteriores, da mais antiga para a mais nova, sem a mensagem atual */
  historico: Mensagem[];
  texto: string;
}

export interface Opcoes {
  canal?: Canal;
  /** endereço do sistema para montar links quando não há FORNUM_DOMAIN */
  origem?: string;
  /** só no simulador: telefone para testar a consulta de pedidos */
  telefoneTeste?: string;
}

export interface Saida {
  mensagens: string[];
  handoff?: { motivo: string };
}

export const modeloAtual = () => process.env.ATENDENTE_MODEL || "claude-haiku-5-5";
export const temChave = () => !!process.env.ANTHROPIC_API_KEY;

const MAX_CHAMADAS = 6;
const MAX_TEXTO = 1500;
const MAX_HISTORICO = 20;
/** respostas por conversa em 24 h, contra quem ficar gastando o modelo */
const MAX_POR_DIA = 60;

/** US$ por milhão de tokens: entrada e saída. Cache: leitura 0,1x e gravação 1,25x a entrada. */
const PRECOS: Record<string, [number, number]> = { "claude-haiku-5-5": [0.1, 0.5], "claude-sonnet-5-6": [2, 10] };

const AVISO_PESSOA = "Vou chamar alguém da loja para continuar com você por aqui.";
const AVISO_ANEXO = "Por aqui eu só consigo ler mensagens de texto. Vou chamar alguém da loja para continuar com você.";
const avisoCartao = (online: boolean) => `Por segurança, não envie dados de cartão por aqui. O pagamento é feito ${online ? "só pelo app ou na entrega" : "na entrega ou na retirada"}.`;

function paraOModelo(historico: Mensagem[], texto: string): Anthropic.MessageParam[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  const todas = [...historico.slice(-MAX_HISTORICO), { de: "cliente" as const, texto }];
  for (const m of todas) {
    const role = m.de === "cliente" ? "user" : "assistant";
    if (!out.length && role === "assistant") continue;
    const content = (m.de === "loja" ? "[resposta de uma pessoa da loja] " : "") + tirarCartao(m.texto).texto.slice(0, MAX_TEXTO);
    const last = out[out.length - 1];
    if (last?.role === role) last.content += `\n${content}`;
    else out.push({ role, content });
  }
  return out;
}

export async function responderMensagem(entrada: Entrada, opcoes: Opcoes = {}): Promise<Saida> {
  const canal = opcoes.canal ?? "whatsapp";
  const { storeSlug: slug, contato } = entrada;
  const store = await getStoreBySlug(slug);
  if (!store || !(await ready()) || !entrada.texto.trim()) return { mensagens: [] };
  const flags = await getFlags(slug);
  const { config, respostas, exemplos } = atendenteDe(flags.atendente);
  if (!temChave() || (canal === "whatsapp" && !config.ligado)) return { mensagens: [] };
  if (Math.random() < 0.02) await dados.limparAntigos();

  const { texto, tinha } = tirarCartao(entrada.texto.slice(0, MAX_TEXTO));
  const conversa = await dados.abrirConversa(slug, canal, contato.waId, contato.nome.slice(0, 80));
  const primeira = !(await dados.falouHoje(conversa.id));
  await dados.gravarMensagem(conversa.id, "cliente", texto);
  // loja atendendo, ou conversa passada para uma pessoa e ainda não resolvida: só guarda a mensagem
  if (conversa.pausada || conversa.precisa) return { mensagens: [] };
  const online = onlinePayOn(store);

  const origem = opcoes.origem ?? origemPadrao();
  const sub = subdomainOf(slug, flags);
  const ctx: Contexto = { slug, sub, canal, telefone: canal === "simulador" ? opcoes.telefoneTeste ?? "" : contato.waId, origem, conversaId: conversa.id };
  const apresentacao = primeira ? [`Oi! Aqui é o atendente automático da ${store.name}.`, ...(config.boasVindas.trim() ? [config.boasVindas.trim()] : [])] : [];

  const entregar = async (corpo: string[], ferramentas?: unknown[]) => {
    const mensagens = [...apresentacao, ...corpo];
    for (const [i, m] of mensagens.entries()) await dados.gravarMensagem(conversa.id, "agente", m, i === mensagens.length - 1 ? ferramentas : undefined);
    if (ctx.handoff) await dados.marcarHandoff(conversa.id, ctx.handoff.motivo);
    return { mensagens, ...(ctx.handoff ? { handoff: ctx.handoff } : {}) };
  };

  if (tinha) return entregar([avisoCartao(online)]);

  // fora do horário, quando a loja quer o atendente só com ela aberta: resposta fixa, sem chamar o modelo
  if (canal === "whatsapp" && config.quando === "aberta") {
    const clock = await storeClock(slug);
    if (!clock.open) {
      const horario = hoursConfigured(flags.hours) ? flags.hours!.days.map((d, i) => `${WEEKDAYS[i]}: ${d.open ? `${d.from} às ${d.to}` : "fechado"}`).join("\n") : "";
      const link = linksDaLoja(slug, sub, origem).cardapio;
      return entregar([
        `A loja está fechada agora${clock.next ? ` e abre ${whenLabel(clock.next.start)}` : ""}.`,
        ...(horario ? [`Nosso horário:\n${horario}`] : []),
        ...(link ? [`O cardápio está aqui:\n${link}`] : []),
      ]);
    }
  }

  if ((await dados.execucoesHoje(conversa.id)) >= MAX_POR_DIA) {
    ctx.handoff = { motivo: "Muitas mensagens na mesma conversa" };
    return entregar([AVISO_PESSOA]);
  }

  const modelo = modeloAtual();
  const uso = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const usadas: { nome: string; entrada: unknown; resultado: unknown }[] = [];
  let resposta = "";
  let erro: string | null = null;
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 30_000, maxRetries: 1 });
    const agora = new Date().toLocaleString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
    const system: Anthropic.TextBlockParam[] = [
      { type: "text", text: promptFixo(store, config, respostas, exemplos, online), cache_control: { type: "ephemeral" } },
      { type: "text", text: `Agora: ${agora} (Brasília). Nome do cliente no WhatsApp: ${JSON.stringify(contato.nome.slice(0, 60))}.` },
    ];
    const messages = paraOModelo(entrada.historico, texto);
    for (let volta = 1; volta <= MAX_CHAMADAS; volta++) {
      const r = await client.messages.create({
        model: modelo,
        max_tokens: 2048,
        system,
        tools: FERRAMENTAS,
        // na última volta o modelo precisa responder em texto
        ...(volta === MAX_CHAMADAS ? { tool_choice: { type: "none" as const } } : {}),
        messages,
      });
      uso.input += r.usage.input_tokens;
      uso.output += r.usage.output_tokens;
      uso.cacheRead += r.usage.cache_read_input_tokens ?? 0;
      uso.cacheWrite += r.usage.cache_creation_input_tokens ?? 0;
      if (r.stop_reason !== "tool_use") {
        if (r.stop_reason !== "end_turn") erro = `parada: ${r.stop_reason}`;
        else resposta = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n");
        break;
      }
      const resultados: Anthropic.ToolResultBlockParam[] = [];
      for (const b of r.content) {
        if (b.type !== "tool_use") continue;
        let resultado: unknown;
        let falhou = false;
        try {
          resultado = await usar(ctx, b.name, (b.input ?? {}) as Record<string, unknown>);
        } catch (e) {
          console.error("[atendente]", b.name, e);
          falhou = true;
          resultado = { erro: "A consulta falhou. Chame alguém da loja." };
        }
        usadas.push({ nome: b.name, entrada: b.input, resultado });
        resultados.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(resultado), ...(falhou ? { is_error: true } : {}) });
      }
      messages.push({ role: "assistant", content: r.content }, { role: "user", content: resultados });
    }
  } catch (e) {
    erro = e instanceof Error ? e.message.slice(0, 500) : "falha";
    console.error("[atendente]", erro);
  }

  let corpo = emMensagens(resposta, config.emojis);
  if (!corpo.length) {
    ctx.handoff ??= { motivo: "O atendente não conseguiu responder" };
    corpo = [AVISO_PESSOA];
  }
  // a sacola montada sempre chega ao cliente, mesmo se o modelo esquecer o link
  if (ctx.linkSacola && !corpo.some((m) => m.includes(ctx.linkSacola!))) corpo.push(`Sua sacola está pronta. Confira e conclua pelo app:\n${ctx.linkSacola}`);

  const [pe, ps] = PRECOS[modelo] ?? [0, 0];
  const custoUsd = (uso.input * pe + uso.cacheRead * pe * 0.1 + uso.cacheWrite * pe * 1.25 + uso.output * ps) / 1_000_000;
  await dados.registrarExecucao({ slug, conversaId: conversa.id, entrada: texto, saida: corpo, ferramentas: usadas, modelo, ...uso, custoUsd, erro });

  // alguém da loja pode ter respondido enquanto o modelo pensava
  if (await dados.estaPausada(slug, contato.waId, canal)) return { mensagens: [] };
  return entregar(corpo, usadas);
}

/**
 * O cliente mandou áudio, foto, localização ou documento: nada é interpretado. Avisa uma vez que vai chamar
 * alguém e passa a conversa (depois disso o atendente fica em silêncio até a loja resolver).
 */
export async function passarParaPessoa(slug: string, contato: Entrada["contato"], anexo: string, texto: string): Promise<Saida> {
  const store = await getStoreBySlug(slug);
  if (!store || !(await ready())) return { mensagens: [] };
  const { config } = atendenteDe((await getFlags(slug)).atendente);
  if (!temChave() || !config.ligado) return { mensagens: [] };
  const conversa = await dados.abrirConversa(slug, "whatsapp", contato.waId, contato.nome.slice(0, 80));
  const primeira = !(await dados.falouHoje(conversa.id));
  await dados.gravarMensagem(conversa.id, "cliente", [`[${anexo}]`, tirarCartao(texto.slice(0, MAX_TEXTO)).texto].filter(Boolean).join("\n"));
  if (conversa.pausada || conversa.precisa) return { mensagens: [] };
  const mensagens = [...(primeira ? [`Oi! Aqui é o atendente automático da ${store.name}.`] : []), AVISO_ANEXO];
  for (const m of mensagens) await dados.gravarMensagem(conversa.id, "agente", m);
  const handoff = { motivo: `Cliente mandou ${anexo.toLowerCase()}` };
  await dados.marcarHandoff(conversa.id, handoff.motivo);
  return { mensagens, handoff };
}
