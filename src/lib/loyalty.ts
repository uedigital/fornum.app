// Regras do cashback que valem no navegador (mostrar) e no servidor (conferir).

export interface CashbackSettings {
  enabled: boolean;
  /** percentual sobre os itens pagos, inteiro de 1 a 10 */
  pct: number;
  /** validade de cada crédito, em dias */
  days: number;
  /** pedido mínimo (itens) para usar o saldo */
  minOrderCents: number;
}

export const CASHBACK_DEFAULT: CashbackSettings = { enabled: false, pct: 5, days: 30, minOrderCents: 0 };

const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function invalidCashback(s: CashbackSettings): string | null {
  if (typeof s?.enabled !== "boolean") return "Diga se o cashback está ligado.";
  if (!int(s.pct, 1, 10)) return "O percentual do cashback vai de 1% a 10%, sem casas decimais.";
  if (!int(s.days, 1, 365)) return "A validade vai de 1 a 365 dias.";
  if (!int(s.minOrderCents, 0, 100_000_00)) return "Pedido mínimo inválido.";
  return null;
}

export const ddmm = (d: Date | string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

// ---------- roleta de prêmios ----------

export type PrizeKind = "frete" | "pct" | "valor";
export type WheelId = "novo" | "cliente";

export interface Slice {
  id: string;
  kind: PrizeKind;
  /** pct: de 1 a 10; valor: centavos; frete: 0 */
  value: number;
  /** chance em %, inteira; as fatias de uma roleta somam 100 */
  chance: number;
  minCents: number;
  days: number;
  /** quanto o dono estima que o prêmio custa quando é usado (relatório e teto da semana) */
  costCents: number;
}

export interface Wheel { enabled: boolean; slices: Slice[] }

export interface PrizeRules {
  notOnPromo: boolean;
  pixOnly: boolean;
  /** até 5 categorias; vazio = qualquer item */
  categories: string[];
}

export interface RouletteSettings extends PrizeRules {
  enabled: boolean;
  autoOpen: boolean;
  autoOpenSeconds: number;
  spinAgain: boolean;
  spinAgainDays: number;
  /** 0 = sem teto */
  weeklyCapCents: number;
  /** dias em que aparece: 0 = domingo */
  days: number[];
  showOnCounter: boolean;
  showChances: boolean;
  importedCountAsCustomer: boolean;
  withCashback: boolean;
  wheels: Record<WheelId, Wheel>;
}

/** O que fica guardado no giro: o prêmio e as regras que valiam naquele dia. */
export interface Prize extends PrizeRules {
  kind: PrizeKind;
  value: number;
  minCents: number;
  days: number;
  costCents: number;
}

export const WHEELS: { id: WheelId; label: string }[] = [{ id: "novo", label: "Cliente novo" }, { id: "cliente", label: "Já é cliente" }];
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const reais = (cents: number) => `R$ ${cents % 100 ? (cents / 100).toFixed(2).replace(".", ",") : cents / 100}`;

export const prizeLabel = (p: { kind: PrizeKind; value: number }) => (p.kind === "frete" ? "Entrega grátis" : p.kind === "pct" ? `${p.value}% off` : `${reais(p.value)} off`);

/** Sugestão para o dono não começar do zero; ele edita. `freteCents` = a menor taxa de entrega da loja. */
export function defaultRoulette(freteCents: number): RouletteSettings {
  const slices = (): Slice[] => [
    { id: "a", kind: "frete", value: 0, chance: 49, minCents: 3000, days: 7, costCents: freteCents },
    { id: "b", kind: "pct", value: 5, chance: 30, minCents: 3000, days: 7, costCents: 150 },
    { id: "c", kind: "pct", value: 10, chance: 20, minCents: 3000, days: 7, costCents: 300 },
    { id: "d", kind: "valor", value: 2500, chance: 1, minCents: 15000, days: 7, costCents: 2500 },
  ];
  return {
    enabled: false, autoOpen: false, autoOpenSeconds: 10, spinAgain: false, spinAgainDays: 30, weeklyCapCents: 0, days: [0, 1, 2, 3, 4, 5, 6],
    notOnPromo: false, pixOnly: false, categories: [], showOnCounter: false, showChances: false, importedCountAsCustomer: true, withCashback: true,
    wheels: { novo: { enabled: true, slices: slices() }, cliente: { enabled: true, slices: slices() } },
  };
}

export function splitEven(slices: Slice[]): Slice[] {
  const base = Math.floor(100 / slices.length);
  const rest = 100 - base * slices.length;
  return slices.map((s, i) => ({ ...s, chance: base + (i < rest ? 1 : 0) }));
}

/** Custo médio por giro, pela estimativa de cada fatia. */
export const averageCost = (slices: Slice[]) => Math.round(slices.reduce((t, s) => t + (s.chance * s.costCents) / 100, 0));

export function invalidSlices(slices: Slice[]): string | null {
  if (!Array.isArray(slices) || slices.length < 3 || slices.length > 10) return "Cada roleta tem de 3 a 10 fatias.";
  for (const [i, s] of slices.entries()) {
    const n = `Fatia ${i + 1}:`;
    if (!s || !["frete", "pct", "valor"].includes(s.kind)) return `${n} escolha o prêmio.`;
    if (s.kind === "pct" && !int(s.value, 1, 10)) return `${n} o desconto vai de 1% a 10%.`;
    if (s.kind === "valor" && !int(s.value, 100, 500_00)) return `${n} informe o valor do desconto (de R$ 1 a R$ 500).`;
    if (!int(s.chance, 1, 100)) return `${n} a chance vai de 1% a 100%, sem casas decimais.`;
    if (!int(s.minCents, 0, 100_000_00)) return `${n} compra mínima inválida.`;
    if (!int(s.days, 1, 90)) return `${n} a validade vai de 1 a 90 dias.`;
    if (!int(s.costCents, 0, 100_000_00)) return `${n} custo estimado inválido.`;
  }
  const sum = slices.reduce((t, s) => t + s.chance, 0);
  return sum === 100 ? null : `As chances precisam somar 100% (hoje somam ${sum}%).`;
}

export function invalidRoulette(r: RouletteSettings): string | null {
  const flags = [r?.enabled, r?.autoOpen, r?.spinAgain, r?.notOnPromo, r?.pixOnly, r?.showOnCounter, r?.showChances, r?.importedCountAsCustomer, r?.withCashback];
  if (flags.some((f) => typeof f !== "boolean")) return "Ajustes da roleta incompletos.";
  if (!int(r.autoOpenSeconds, 3, 120)) return "Para abrir sozinha, espere de 3 a 120 segundos.";
  if (!int(r.spinAgainDays, 1, 365)) return "Para girar de novo, de 1 a 365 dias.";
  if (!int(r.weeklyCapCents, 0, 100_000_00)) return "Teto da semana inválido.";
  if (!Array.isArray(r.days) || !r.days.every((d) => int(d, 0, 6)) || r.days.length === 0) return "Escolha pelo menos um dia da semana.";
  if (!Array.isArray(r.categories) || r.categories.length > 5 || !r.categories.every((c) => typeof c === "string")) return "Escolha no máximo 5 categorias.";
  for (const w of WHEELS) {
    const wheel = r.wheels?.[w.id];
    if (typeof wheel?.enabled !== "boolean") return "Ajustes da roleta incompletos.";
    const problem = invalidSlices(wheel.slices);
    if (problem) return `Roleta "${w.label}". ${problem}`;
  }
  if (r.enabled && !r.wheels.novo.enabled && !r.wheels.cliente.enabled) return "Ligue pelo menos uma das duas roletas.";
  return null;
}

/** `n` é um número sorteado de 0 a 99; devolve a fatia. O sorteio em si é só do servidor. */
export function pickSlice(slices: Slice[], n: number): number {
  let acc = 0;
  for (let i = 0; i < slices.length; i++) {
    acc += slices[i].chance;
    if (n < acc) return i;
  }
  return slices.length - 1;
}

// horário de Brasília (UTC−3, sem horário de verão)
const BRT = 3 * 3600_000;
export const weekdayBR = (at: number) => new Date(at - BRT).getUTCDay();
/** Segunda-feira 00:00 (Brasília) da semana de `at`. */
export function weekStart(at: number): number {
  const d = new Date(at - BRT);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) + BRT;
}

export function rouletteVisible(r: RouletteSettings, at: number, spentCents: number): boolean {
  return r.enabled && (r.wheels.novo.enabled || r.wheels.cliente.enabled) && r.days.includes(weekdayBR(at)) && !(r.weeklyCapCents > 0 && spentCents >= r.weeklyCapCents);
}

export interface PrizeContext {
  subtotalCents: number;
  feeCents: number;
  delivery: boolean;
  hasPromo: boolean;
  categoryIds: string[];
  /** forma de pagamento escolhida ("pix" = Pix pelo cardápio) */
  method: string;
  /** a loja tem pagamento online ligado */
  onlinePay: boolean;
}

/** Desconto do prêmio neste pedido, ou o motivo de não valer. */
export function applyPrize(p: Prize, c: PrizeContext, categoryName: (id: string) => string = (id) => id): { cents: number; reason: string | null } {
  const no = (reason: string) => ({ cents: 0, reason });
  if (c.subtotalCents < p.minCents) return no(`Vale em pedidos a partir de ${reais(p.minCents)} em itens.`);
  if (p.notOnPromo && c.hasPromo) return no("Não vale com item em promoção na sacola.");
  if (p.categories.length && !p.categories.some((id) => c.categoryIds.includes(id))) return no(`Vale com um item de: ${p.categories.map(categoryName).join(", ")}.`);
  if (p.pixOnly && c.onlinePay && c.method !== "pix") return no("Vale só pagando no Pix pelo cardápio.");
  if (p.kind === "frete") {
    if (!c.delivery) return no("A entrega grátis vale só em pedido para entrega.");
    if (c.feeCents <= 0) return no("A entrega deste pedido já é grátis.");
    return { cents: c.feeCents, reason: null };
  }
  return { cents: p.kind === "pct" ? Math.floor((c.subtotalCents * p.value) / 100) : Math.min(p.value, c.subtotalCents), reason: null };
}
