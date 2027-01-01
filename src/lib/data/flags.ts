// Chaves de operação da loja, guardadas no banco. Só no servidor.

import { ready } from "@/lib/db";
import type { Scheduling, StoreHours } from "@/lib/hours";
import type { CourierPayRule, DeliverySettings, DiningSettings, DistanceBand } from "@/lib/types";
import * as mock from "./mock";
import { subdomainOf } from "@/lib/subdomain";
import { CARD_TIERS_DEFAULT, type CardTier } from "@/lib/fees";
import type { AtendenteSettings } from "@/lib/atendente/config";
import { CASHBACK_DEFAULT, defaultRoulette, type CashbackSettings, type RouletteSettings } from "@/lib/loyalty";

export { cardFeePct, cardTierFor, CARD_TIERS_DEFAULT, type CardTier } from "@/lib/fees";

/** passos do iFood que o Fornum não consegue conferir sozinho: o lojista marca */
export interface IfoodSteps { autorizado?: boolean; aceite?: boolean }
export interface Food99Steps { conta?: boolean; teste?: boolean; homologado?: boolean }

export interface StoreFlags {
  /** endereço público: <subdomain>.fornum.com.br (sem ele vale o padrão de lib/subdomain ou o slug) */
  subdomain?: string;
  /** Delivery, Retirada, consumo local, mesas e taxa de serviço */
  dining?: DiningSettings;
  ifoodSteps?: IfoodSteps;
  /** passos da 99Food que o Fornum não consegue conferir sozinho */
  food99Steps?: Food99Steps;
  /** mostra os pedidos, conversas, clientes e mesas de exemplo junto com os reais */
  demo: boolean;
  /** horário de funcionamento; null enquanto o Administrador não definir (aí a loja conta como sempre aberta) */
  hours: StoreHours | null;
  scheduling: Scheduling;
  /** diária e mínimo garantido dos motoboys */
  courierRule: CourierPayRule;
  /** faixas de km (taxa do cliente, repasse do motoboy, tempo) e regras da entrega */
  delivery: { bands: DistanceBand[]; settings: DeliverySettings };
  /** ponto de saída das entregas (endereço da loja no mapa); sem ele, não há entrega */
  origin: { lat: number; lng: number; formatted: string } | null;
  /** endereço completo da loja, cadastrado em Configurações */
  address: StoreAddress | null;
  /** abrir ou pausar pelo quadro de pedidos, fora do horário salvo; vale até a próxima virada do horário */
  override: StoreOverride | null;
  /** inclusões de cardápio pedidas pelo dono e já feitas uma vez (não voltam se ele apagar depois) */
  seeds?: string[];
  /** foto de capa do cardápio do cliente (undefined: a padrão da loja, se houver; null: sem capa) */
  coverUrl?: string | null;
  /** logo redondo do cardápio (undefined: o padrão da loja, se houver; null: só a inicial) */
  logoUrl?: string | null;
  /** custos do mês e metas, para o resultado e o preço sugerido */
  finance?: FinanceSettings;
  /** integrações do cardápio: pixels, GTM, SEO e link da bio */
  marketing?: MarketingSettings;
  /** atendente automático do WhatsApp: ajustes, respostas típicas e exemplos */
  atendente?: AtendenteSettings;
  /** cashback: percentual, validade e pedido mínimo */
  cashback?: CashbackSettings;
  /** roleta de prêmios do cardápio */
  roulette?: RouletteSettings;
}

export const diningOf = (f: StoreFlags): DiningSettings => ({ ...mock.diningSettings, ...(f.dining ?? {}) });

export const cashbackOf = (f: StoreFlags): CashbackSettings => ({ ...CASHBACK_DEFAULT, ...(f.cashback ?? {}) });

/** Sem nada salvo: desligada, com as fatias sugeridas e a menor taxa de entrega como custo do frete grátis. */
export const rouletteOf = (f: StoreFlags): RouletteSettings => f.roulette ?? defaultRoulette(f.delivery.bands[0]?.customerFeeCents ?? 0);

export interface BioLink { label: string; url: string }

export interface MarketingSettings {
  /** Pixel do Meta (Facebook e Instagram): só números */
  metaPixelId: string;
  /** Pixel do TikTok: letras maiúsculas e números */
  tiktokPixelId: string;
  /** Google Tag Manager: GTM-XXXXXXX */
  gtmId: string;
  /** título e descrição do cardápio no Google; vazio = o Fornum monta */
  seoTitle: string;
  seoDescription: string;
  /** @ do Instagram, sem a arroba */
  instagram: string;
  /** links extras da página da bio */
  bioLinks: BioLink[];
  /** códigos de teste das APIs de conversão (Eventos de teste no Meta, Test events no TikTok); vazio fora do teste */
  metaTestCode: string;
  tiktokTestCode: string;
}

export const MARKETING_DEFAULT: MarketingSettings = { metaPixelId: "", tiktokPixelId: "", gtmId: "", seoTitle: "", seoDescription: "", instagram: "", bioLinks: [], metaTestCode: "", tiktokTestCode: "" };
export const marketingOf = (f: StoreFlags): MarketingSettings => ({ ...MARKETING_DEFAULT, ...(f.marketing ?? {}) });

export interface FinanceSettings {
  /** custos fixos por mês, em centavos */
  rentCents: number;
  powerCents: number;
  internetCents: number;
  proLaboreCents: number;
  salariesCents: number;
  otherCents: number;
  /** pizzas vendidas por mês (para dividir os custos fixos); null = usar o que o Fornum registrou */
  pizzasPerMonth: number | null;
  /** taxa média de cartão e Pix sobre a venda, em %: calculada pelas taxas abaixo e pelo jeito que os clientes pagaram */
  paymentFeePct: number;
  /** maquininha: taxas por faixa de faturamento do mês (a faixa vale quando o mês passa de fromCents) */
  cardTiers: CardTier[];
  /** maquininha: Pix e vale, em % (não mudam com o faturamento) */
  cardPixPct: number;
  voucherPct: number;
  /** maquininha: quanto das vendas nela é débito, crédito, Pix e vale (soma 100) */
  mixDebitPct: number;
  mixCreditPct: number;
  mixPixPct: number;
  mixVoucherPct: number;
  /** versão das taxas: 2 = tabela por faixa e Mercado Pago com recebimento na hora */
  feesVersion?: number;
  /** Mercado Pago (pagamento pelo cardápio): crédito à vista com recebimento na hora, e Pix, em % */
  mpCreditPct: number;
  mpPixPct: number;
  /** comissão do iFood sobre o pedido, em % (depende do plano da loja) */
  ifoodFeePct: number;
  /** comissão da 99Food sobre o pedido, em % */
  food99FeePct: number;
  /** imposto sobre a venda do que a loja produz (pizza, doce), em %: no Simples, Anexo I começa em 4% */
  taxPct: number;
  /** imposto sobre a revenda de bebidas industrializadas, em %: menor, porque PIS, Cofins e ICMS já foram pagos antes (monofásico e ST) */
  resaleTaxPct: number;
  /** categorias do cardápio que são revenda (bebidas) */
  resaleCategoryIds: string[] | null;
  /** lucro que a loja quer em cada venda, em % */
  profitPct: number;
}

export const FINANCE_DEFAULT: FinanceSettings = {
  rentCents: 0, powerCents: 0, internetCents: 0, proLaboreCents: 0, salariesCents: 0, otherCents: 0,
  pizzasPerMonth: null, paymentFeePct: 3,
  cardTiers: CARD_TIERS_DEFAULT, cardPixPct: 0, voucherPct: 0, mixDebitPct: 40, mixCreditPct: 50, mixPixPct: 0, mixVoucherPct: 10, feesVersion: 2, mpCreditPct: 4.98, mpPixPct: 0.99, ifoodFeePct: 0, food99FeePct: 0, taxPct: 0, resaleTaxPct: 0, resaleCategoryIds: null, profitPct: 20,
};

export interface StoreOverride {
  state: "open" | "closed";
  /** motivo da pausa, mostrado no cardápio */
  reason: string;
  /** quando o horário salvo volta a mandar (null: até alguém mudar) */
  until: number | null;
  at: number;
  by: string;
}

export interface StoreAddress {
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  cep: string;
}

export const addressLine = (a: StoreAddress) =>
  `${a.street}, ${a.number}${a.complement ? `, ${a.complement}` : ""}, ${a.district}, ${a.city}, ${a.state}, ${a.cep}`;

const g = globalThis as typeof globalThis & { __fornumFlags?: Map<string, StoreFlags> };
const memory = (g.__fornumFlags ??= new Map<string, StoreFlags>());
const DEFAULT: StoreFlags = { demo: true, hours: null, scheduling: { enabled: false, perSlot: 3 }, courierRule: { dailyCents: 3000, minimumCents: 8000 },
  // tabela da Hugo's passada pelo Rodrigo em 27/12, até o Administrador salvar outra
  delivery: { bands: mock.distanceBands, settings: mock.deliverySettings },
  origin: null,
  // Hugo's (endereço passado pelo Rodrigo em 28/12), até o Administrador salvar outro
  override: null,
  address: { street: "Rua Alberto Lindner", number: "224", complement: "", district: "Vila Nova", city: "Novo Hamburgo", state: "RS", cep: "93525-040" },
};

export async function getFlags(storeSlug: string): Promise<StoreFlags> {
  const sql = await ready();
  if (!sql) return structuredClone({ ...DEFAULT, ...memory.get(storeSlug) });
  const [row] = await sql<{ data: Partial<StoreFlags> }[]>`select data from store_settings where store_slug = ${storeSlug}`;
  return structuredClone({ ...DEFAULT, ...row?.data });
}

export async function setFlags(storeSlug: string, patch: Partial<StoreFlags>) {
  const next = { ...(await getFlags(storeSlug)), ...patch };
  const sql = await ready();
  if (!sql) {
    memory.set(storeSlug, next);
    return next;
  }
  await sql`
    insert into store_settings (store_slug, data) values (${storeSlug}, ${sql.json(next as never)})
    on conflict (store_slug) do update set data = excluded.data, updated_at = now()`;
  return next;
}

/** Subdomínio público da loja. Com o banco fora do ar, vale o padrão (o endereço não pode depender dele). */
export async function publicSub(storeSlug: string): Promise<string> {
  const flags = await getFlags(storeSlug).catch((e) => {
    console.error("[subdominio]", e instanceof Error ? e.message : e);
    return undefined;
  });
  return subdomainOf(storeSlug, flags);
}

/** Capa do cardápio: a que o dono subiu, a padrão da loja, ou nenhuma. */
export function coverOf(storeSlug: string, flags: Pick<StoreFlags, "coverUrl">): string | null {
  if (flags.coverUrl !== undefined) return flags.coverUrl;
  return storeSlug === "hugos-pizza" ? "/fotos/hugos-pizza/capa.webp" : null;
}

/** Logo do cardápio: o que o dono subiu, o padrão da loja, ou nenhum (aparece a inicial). */
export function logoOf(storeSlug: string, flags: Pick<StoreFlags, "logoUrl">): string | null {
  if (flags.logoUrl !== undefined) return flags.logoUrl;
  return storeSlug === "hugos-pizza" ? "/fotos/hugos-pizza/logo.webp" : null;
}

