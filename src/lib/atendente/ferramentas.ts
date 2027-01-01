// Ferramentas do atendente. Tudo o que ele afirma sobre a loja sai daqui, lido dos dados reais.
// O que vem do modelo é conferido como se viesse de fora.

import type Anthropic from "@anthropic-ai/sdk";
import { ready } from "@/lib/db";
import { getStoreBySlug } from "@/lib/data";
import { diningOf, getFlags } from "@/lib/data/flags";
import { storeClock } from "@/lib/data/schedule";
import { quote, SEM_ENTREGA } from "@/lib/delivery";
import { distanceTo, GeoError, mapsOn, storeOrigin, tooManyLookups } from "@/lib/geo";
import { hoursConfigured, WEEKDAYS, whenLabel } from "@/lib/hours";
import { priceLine, type MenuPick } from "@/lib/menu-price";
import { money } from "@/lib/money";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { activeCrusts } from "@/lib/pizza";
import { linkCodes } from "@/lib/short-link";
import type { Product } from "@/lib/types";
import { linksDaLoja } from "./links";
import { cardapioVisivel, guardarSacola, type ItemSacola } from "./sacola";
import { chaveTelefone, semAcento, tirarCartao } from "./texto";

export interface Contexto {
  slug: string;
  /** subdomínio público da loja, para os links */
  sub: string;
  canal: "whatsapp" | "simulador";
  /** telefone do cliente, vindo do WhatsApp (nunca do texto da conversa) */
  telefone: string;
  origem: string;
  conversaId: number | null;
  handoff?: { motivo: string };
  linkSacola?: string;
}

const txt = { type: "string" } as const;
const lista = { type: "array", items: { type: "string" } } as const;

export const FERRAMENTAS: Anthropic.Tool[] = [
  {
    name: "buscar_no_cardapio",
    description: "Procura produtos no cardápio atual: preço, descrição, disponibilidade, sabores, bordas, adicionais e o link do produto. Busque uma palavra ou sabor por vez (ex.: 'calabresa', 'coca', 'combo'). Busca vazia lista as categorias.",
    input_schema: { type: "object", properties: { texto: txt }, required: ["texto"] },
  },
  {
    name: "info_da_loja",
    description: "Loja aberta ou fechada agora, horário, endereço, retirada, entrega (área, mínimo, tempo) e formas de pagamento.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "taxa_de_entrega",
    description: "Calcula a taxa e o tempo de entrega para um endereço (rua, número e bairro) ou CEP informado pelo cliente.",
    input_schema: { type: "object", properties: { endereco: txt }, required: ["endereco"] },
  },
  {
    name: "montar_sacola",
    description: "Monta a sacola do cliente e devolve o total e o link para ele concluir o pedido no app. Use os ids devolvidos por buscar_no_cardapio. Mande a sacola inteira a cada chamada.",
    input_schema: {
      type: "object",
      properties: {
        itens: {
          type: "array",
          items: {
            type: "object",
            properties: {
              produto_id: txt,
              quantidade: { type: "integer", minimum: 1, maximum: 50 },
              sabores: { ...lista, description: "pizza com mais de um sabor: ids dos OUTROS sabores" },
              borda: { ...txt, description: "id da borda" },
              adicionais: { ...lista, description: "ids dos adicionais" },
              pizzas: { ...lista, description: "só combo: ids dos sabores de cada pizza" },
              bebidas: { ...lista, description: "só combo: nomes das bebidas" },
              observacao: txt,
            },
            required: ["produto_id", "quantidade"],
          },
        },
        recebimento: { type: "string", enum: ["entrega", "retirada"] },
        endereco: { ...txt, description: "endereço de entrega (rua, número e bairro), só se o cliente informou na conversa" },
      },
      required: ["itens"],
    },
  },
  {
    name: "pedidos_do_cliente",
    description: "Últimos pedidos e a situação deles, só do telefone desta conversa.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "chamar_atendente",
    description: "Passa a conversa para uma pessoa da loja: quando o cliente pede, reclama, quer cancelar ou mudar pedido feito, fala de problema na entrega ou no pagamento, ou quando você não sabe responder.",
    input_schema: { type: "object", properties: { motivo: txt }, required: ["motivo"] },
  },
];

const SEM_RETIRADA = "A loja não está aceitando retirada, só entrega.";
const preco = (p: Product) => p.promoPriceCents ?? p.priceCents;
const VAZIAS = new Set(["de", "da", "do", "e", "com", "a", "o", "uma", "um", "pizza", "pizzas"]);

async function buscar(ctx: Contexto, texto: string) {
  const menu = await cardapioVisivel(ctx.slug);
  const termos = semAcento(texto).split(/[^a-z0-9]+/).filter((t) => t && !VAZIAS.has(t)).map((t) => t.replace(/s$/, ""));
  const cat = new Map(menu.categories.map((c) => [c.id, c.name]));
  const achados = menu.products
    .map((p) => {
      const nome = semAcento(p.name);
      const resto = semAcento(`${p.description} ${cat.get(p.categoryId)}`);
      return { p, pontos: termos.reduce((t, x) => t + (nome.includes(x) ? 3 : resto.includes(x) ? 1 : 0), 0) };
    })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || Number(b.p.available) - Number(a.p.available))
    .slice(0, 8)
    .map((x) => x.p);
  const links = linksDaLoja(ctx.slug, ctx.sub, ctx.origem);
  if (!achados.length) return { produtos: [], categorias: menu.categories.map((c) => c.name), link_do_cardapio: links.cardapio };
  const codes = linkCodes(menu.products);
  const grupos = new Set(achados.flatMap((p) => p.complementGroupIds));
  const temPizza = achados.some((p) => p.isPizza);
  return {
    produtos: achados.map((p) => ({
      id: p.id,
      nome: p.name,
      descricao: p.description,
      categoria: cat.get(p.categoryId),
      preco: money(preco(p)),
      ...(p.promoPriceCents !== null ? { preco_sem_promocao: money(p.priceCents) } : {}),
      disponivel: p.available,
      pizza: p.isPizza,
      link: links.produto(codes.get(p.id)!),
      ...(p.complementGroupIds.length ? { grupos_de_adicionais: p.complementGroupIds } : {}),
      ...(p.combo
        ? {
            combo: {
              pizzas_a_escolher: p.combo.pizzas,
              sabores: p.combo.flavorOptions.map((o) => ({ id: o.id, nome: o.name, ...(o.extraCents ? { acrescimo: money(o.extraCents) } : {}) })),
              bebidas_a_escolher: p.combo.drinks,
              bebidas: p.combo.drinkOptions,
              ja_vem: p.combo.fixed ?? [],
            },
          }
        : {}),
    })),
    adicionais: menu.complements.filter((g) => grupos.has(g.id)).map((g) => ({ grupo: g.id, pergunta: g.name, maximo: g.max, opcoes: g.options.map((o) => ({ id: o.id, nome: o.name, preco: money(o.priceCents) })) })),
    ...(temPizza
      ? {
          regras_da_pizza: {
            maximo_de_sabores: menu.pizzaRules.maxFlavors,
            cobranca: menu.pizzaRules.pricing === "mais_cara" ? "pelo sabor mais caro" : "média dos sabores",
            bordas: activeCrusts(menu.pizzaRules).map((c) => ({ id: c.id, nome: c.name, preco: money(c.priceCents) })),
          },
        }
      : {}),
    observacao: "O cardápio não tem campo de tamanho ou fatias: só afirme o que estiver no nome, na descrição ou nas respostas da loja.",
  };
}

/** Mesmo critério do cardápio: sem Google Maps (ou sem a loja localizada) não há entrega nem taxa. */
async function entregaDisponivel(slug: string) {
  return diningOf(await getFlags(slug)).delivery && mapsOn() && !!(await storeOrigin(slug).catch(() => null));
}

async function info(ctx: Contexto) {
  const [flags, clock, store] = await Promise.all([getFlags(ctx.slug), storeClock(ctx.slug), getStoreBySlug(ctx.slug)]);
  const { bands, settings } = flags.delivery;
  const a = flags.address;
  const etas = bands.map((b) => b.etaMin);
  const [entrega, online] = [await entregaDisponivel(ctx.slug), !!store && onlinePayOn(store)];
  return {
    loja: store?.name,
    telefone: store?.whatsapp,
    agora: clock.open ? "aberta" : clock.manual?.state === "closed" ? `pedidos pausados${clock.manual.reason ? `: ${clock.manual.reason}` : ""}` : "fechada",
    proxima_abertura: !clock.open && clock.next ? whenLabel(clock.next.start) : undefined,
    aceita_agendamento_com_a_loja_fechada: clock.scheduling.enabled,
    horario: hoursConfigured(flags.hours)
      ? flags.hours!.days.map((d, i) => `${WEEKDAYS[i]}: ${d.open ? `${d.from} às ${d.to}` : "fechado"}`)
      : "horário não cadastrado (se perguntarem, chame alguém da loja)",
    endereco: a ? `${a.street}, ${a.number}${a.complement ? `, ${a.complement}` : ""}, ${a.district}, ${a.city}/${a.state}` : "não cadastrado",
    retirada: diningOf(flags).pickup ? "o cliente pode retirar na loja, sem taxa e sem pedido mínimo; o app informa cerca de 30 min" : SEM_RETIRADA,
    entrega: !entrega ? SEM_ENTREGA : {
      pedido_minimo: money(settings.minOrderCents),
      raio_maximo_km: settings.maxRadiusKm,
      gratis_acima_de: settings.freeAboveCents === null ? undefined : money(settings.freeAboveCents),
      tempo: etas.length ? `de ${Math.min(...etas)} a ${Math.max(...etas)} min, conforme a distância` : undefined,
    },
    pagamento: {
      pelo_app: online ? ["Pix", "cartão de crédito"] : "não há pagamento pelo app nesta loja",
      na_entrega_ou_retirada: ["maquininha (crédito ou débito)", "dinheiro"],
    },
    link_do_cardapio: linksDaLoja(ctx.slug, ctx.sub, ctx.origem).cardapio,
  };
}

async function taxa(ctx: Contexto, endereco: string) {
  const noApp = { calculado: false, orientacao: "Diga que o valor da entrega aparece no app quando o cliente informar o endereço.", link_do_cardapio: linksDaLoja(ctx.slug, ctx.sub, ctx.origem).cardapio };
  const address = endereco.trim().slice(0, 200);
  if (address.length < 5) return { erro: "Peça a rua, o número e o bairro, ou o CEP." };
  const semEntrega = { calculado: false, entrega: false, mensagem: SEM_ENTREGA, orientacao: "Responda com esta mensagem, sem prometer taxa nem prazo de entrega." };
  const modos = diningOf(await getFlags(ctx.slug));
  if (!modos.delivery || !mapsOn()) return semEntrega;
  if (await tooManyLookups(`atendente:${ctx.slug}:${ctx.telefone || ctx.conversaId}`)) return noApp;
  try {
    const origin = await storeOrigin(ctx.slug);
    if (!origin) return semEntrega;
    const [{ delivery, address: loja }, store] = await Promise.all([getFlags(ctx.slug), getStoreBySlug(ctx.slug)]);
    const d = await distanceTo(ctx.slug, origin, address, loja ? `${loja.city}, ${loja.state}` : store!.city);
    const q = quote(delivery.bands, delivery.settings, d.km);
    if (!q.ok) return { calculado: true, endereco: d.formatted, entrega: false, motivo: modos.pickup ? "fora da área de entrega; dá para retirar na loja" : "fora da área de entrega" };
    return {
      calculado: true,
      endereco: d.formatted,
      entrega: true,
      taxa: q.feeCents ? money(q.feeCents) : "grátis",
      tempo_min: q.band.etaMin,
      pedido_minimo: money(delivery.settings.minOrderCents),
      gratis_acima_de: delivery.settings.freeAboveCents === null ? undefined : money(delivery.settings.freeAboveCents),
    };
  } catch (e) {
    if (e instanceof GeoError) return { erro: e.message };
    throw e;
  }
}

const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 30) : []);

async function montar(ctx: Contexto, entrada: Record<string, unknown>) {
  const brutos = Array.isArray(entrada.itens) ? entrada.itens : [];
  if (!brutos.length || brutos.length > 40) return { erro: "A sacola precisa ter de 1 a 40 itens." };
  const menu = await cardapioVisivel(ctx.slug);
  const itens: ItemSacola[] = [];
  const resumo: { quantidade: number; item: string; detalhe?: string; valor: string }[] = [];
  const erros: string[] = [];
  for (const raw of brutos as Record<string, unknown>[]) {
    const id = String(raw?.produto_id ?? "");
    const qty = Number(raw?.quantidade);
    const p = menu.products.find((x) => x.id === id);
    if (!p) { erros.push(`Produto ${id} não está no cardápio agora. Busque de novo.`); continue; }
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) { erros.push(`Quantidade inválida em ${p.name}.`); continue; }
    const outros = textos(raw.sabores).filter((s) => s !== id);
    const pick: MenuPick = p.combo
      ? { kind: "combo", productId: id, pizzas: textos(raw.pizzas), drinks: textos(raw.bebidas), options: textos(raw.adicionais) }
      : {
          kind: "item",
          productId: id,
          flavors: p.isPizza ? [id, ...outros] : undefined,
          crust: typeof raw.borda === "string" && raw.borda ? raw.borda : null,
          options: textos(raw.adicionais),
          note: typeof raw.observacao === "string" ? raw.observacao.slice(0, 120) : "",
        };
    const line = priceLine(menu, pick);
    if (typeof line === "string") { erros.push(line); continue; }
    itens.push({ pick, qty, nome: line.name, unitCents: line.unitCents });
    resumo.push({ quantidade: qty, item: line.name, detalhe: line.detail, valor: money(qty * line.unitCents) });
  }
  if (erros.length) return { sacola_criada: false, erros };
  const pediu = entrada.recebimento === "retirada" ? "retirada" : entrada.recebimento === "entrega" ? "delivery" : null;
  const texto = typeof entrada.endereco === "string" ? tirarCartao(entrada.endereco.trim().slice(0, 200)).texto : "";
  const entrega = await entregaDisponivel(ctx.slug);
  const { delivery: faz, pickup: retira } = diningOf(await getFlags(ctx.slug));
  if (pediu === "retirada" && !retira) return { sacola_criada: false, erros: [SEM_RETIRADA] };
  if (pediu === "delivery" && !faz) return { sacola_criada: false, erros: ["A loja não está fazendo entregas."] };
  const modo = !retira ? "delivery" : !entrega ? "retirada" : pediu ?? (texto.length >= 5 ? "delivery" : null);
  // só o texto vai com o link: a distância e a taxa são calculadas de novo no app
  const endereco = modo === "delivery" && texto.length >= 5 ? texto : null;
  const links = linksDaLoja(ctx.slug, ctx.sub, ctx.origem);
  if (!links.sacola("x")) return { erro: "O sistema está sem endereço para gerar links. Chame alguém da loja." };
  const link = links.sacola(await guardarSacola(ctx.slug, ctx.canal, ctx.conversaId, itens, modo, endereco))!;
  ctx.linkSacola = link;
  const subtotal = itens.reduce((t, i) => t + i.qty * i.unitCents, 0);
  const { delivery } = await getFlags(ctx.slug);
  const falta = modo !== "retirada" ? delivery.settings.minOrderCents - subtotal : 0;
  return {
    sacola_criada: true,
    itens: resumo,
    total_dos_itens: money(subtotal),
    entrega: modo === "delivery" && !entrega ? "a entrega não está disponível agora" : !entrega ? SEM_ENTREGA : modo === "retirada" ? "retirada, sem taxa" : "a taxa de entrega é somada no app, pelo endereço",
    ...(endereco ? { endereco_no_link: "o endereço vai preenchido no app e o cliente pode trocar" } : {}),
    ...(falta > 0 ? { aviso: `Para entrega faltam ${money(falta)} para o pedido mínimo.${retira ? " Retirando na loja não há mínimo." : ""}` } : {}),
    link,
    validade: "24 horas",
  };
}

const SITUACAO: Record<string, string> = {
  analise: "recebido, aguardando a loja aceitar",
  preparo: "em preparo",
  pronto: "pronto",
  entrega: "saiu para entrega",
  finalizado: "concluído",
  cancelado: "cancelado",
};

async function pedidos(ctx: Contexto) {
  const sql = await ready();
  const tel = chaveTelefone(ctx.telefone);
  if (!sql || !tel) return { pedidos: [], observacao: "Não há telefone para consultar nesta conversa." };
  const rows = await sql<{ code: string; status: string; payment_status: string; total_cents: number; type: string; created_at: Date; items: { qty: number; name: string }[] }[]>`
    select code, status, payment_status, total_cents, type, created_at, items from orders
    where store_slug = ${ctx.slug} and origin not in ('ifood', '99food')
      and length(customer_phone) in (10, 11) and left(customer_phone, 2) = ${tel.ddd} and right(customer_phone, 8) = ${tel.fim}
    order by created_at desc limit 3`;
  return {
    pedidos: rows.map((r) => ({
      codigo: r.code,
      feito_em: r.created_at.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }),
      situacao: r.payment_status === "aguardando" ? "aguardando o pagamento" : r.payment_status === "recusado" ? "pagamento recusado" : SITUACAO[r.status],
      recebimento: r.type === "delivery" ? "entrega" : "retirada",
      itens: r.items.map((i) => `${i.qty}x ${i.name}`),
      total: money(r.total_cents),
    })),
  };
}

export async function usar(ctx: Contexto, nome: string, entrada: Record<string, unknown>): Promise<unknown> {
  switch (nome) {
    case "buscar_no_cardapio": return buscar(ctx, String(entrada.texto ?? "").slice(0, 100));
    case "info_da_loja": return info(ctx);
    case "taxa_de_entrega": return taxa(ctx, String(entrada.endereco ?? ""));
    case "montar_sacola": return montar(ctx, entrada);
    case "pedidos_do_cliente": return pedidos(ctx);
    case "chamar_atendente":
      ctx.handoff = { motivo: String(entrada.motivo ?? "").slice(0, 200) || "Precisa de uma pessoa da loja" };
      return { ok: true, orientacao: "Avise o cliente, em uma frase, que alguém da loja vai continuar a conversa. Não prometa prazo." };
    default: return { erro: "Ferramenta desconhecida." };
  }
}
