// Horário de funcionamento e pedidos agendados. Roda no navegador e no servidor.
// O relógio é o de Brasília (UTC−3, sem horário de verão desde 2019).

export interface DayHours {
  open: boolean;
  /** "HH:MM" */
  from: string;
  /** "HH:MM"; menor que `from` quer dizer que passa da meia-noite */
  to: string;
}

export interface StoreHours {
  /** 0 = domingo … 6 = sábado */
  days: DayHours[];
}

export interface Scheduling {
  /** a loja aceita pedido com a loja fechada, para a abertura ou um horário marcado */
  enabled: boolean;
  /** quantos pedidos cabem em cada intervalo de 15 minutos */
  perSlot: number;
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const SLOT_MIN = 15;
const OFFSET = "-03:00";
const DAY = 86_400_000;

export const emptyHours = (): StoreHours => ({ days: WEEKDAYS.map(() => ({ open: false, from: "18:00", to: "23:00" })) });
export const hoursConfigured = (h: StoreHours | null | undefined) => !!h && h.days.some((d) => d.open);

const validTime = (t: unknown) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function invalidHours(h: unknown): string | null {
  const x = h as StoreHours | null;
  if (!x || !Array.isArray(x.days) || x.days.length !== 7) return "Horários incompletos.";
  for (const [i, d] of x.days.entries()) {
    if (typeof d?.open !== "boolean" || !validTime(d.from) || !validTime(d.to)) return `Horário inválido em ${WEEKDAYS[i]}.`;
    if (d.open && d.from === d.to) return `Em ${WEEKDAYS[i]}, a abertura e o fechamento são iguais.`;
  }
  return null;
}

/** Dia (AAAA-MM-DD) e dia da semana em Brasília. */
function spDay(t: number) {
  const ymd = new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const dow = new Date(`${ymd}T12:00:00${OFFSET}`).getUTCDay();
  return { ymd, dow };
}
const at = (ymd: string, hhmm: string) => Date.parse(`${ymd}T${hhmm}:00${OFFSET}`);

export interface Period {
  start: number;
  end: number;
}

/** O expediente que começa no dia de `t` (pode terminar no dia seguinte). */
function periodOf(h: StoreHours, t: number): Period | null {
  const { ymd, dow } = spDay(t);
  const d = h.days[dow];
  if (!d?.open) return null;
  const start = at(ymd, d.from);
  let end = at(ymd, d.to);
  if (end <= start) end += DAY;
  return { start, end };
}

/** Expediente em andamento agora, ou null com a loja fechada. Sem horário definido, a loja conta como aberta. */
export function currentPeriod(h: StoreHours | null | undefined, now = Date.now()): Period | null | "sempre" {
  if (!hoursConfigured(h)) return "sempre";
  for (const t of [now, now - DAY]) {
    const p = periodOf(h!, t);
    if (p && now >= p.start && now < p.end) return p;
  }
  return null;
}

export function nextOpening(h: StoreHours | null | undefined, now = Date.now()): Period | null {
  if (!hoursConfigured(h)) return null;
  for (let i = 0; i <= 7; i++) {
    const p = periodOf(h!, now + i * DAY);
    if (p && p.start > now) return p;
  }
  return null;
}

/** Inícios dos intervalos de 15 minutos de um expediente (o último começa antes do fechamento). */
export function slotsOf(p: Period, after = 0): number[] {
  const out: number[] = [];
  for (let s = p.start; s < p.end; s += SLOT_MIN * 60_000) if (s >= after) out.push(s);
  return out;
}

export const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** "hoje", "amanhã" ou o dia da semana. */
export function dayWord(t: number, now = Date.now()) {
  const a = spDay(t).ymd;
  if (a === spDay(now).ymd) return "hoje";
  if (a === spDay(now + DAY).ymd) return "amanhã";
  return WEEKDAYS[spDay(t).dow].toLowerCase();
}

export const whenLabel = (t: number, now = Date.now()) => `${dayWord(t, now)} às ${hhmm(t)}`;

/** Texto do agendamento: aceita ISO (pedidos reais) ou "HH:MM" (exemplo). */
export const scheduleText = (v: string) => (Number.isNaN(Date.parse(v)) ? `hoje às ${v}` : whenLabel(Date.parse(v)));

/** Próxima virada do horário salvo: o fechamento do expediente atual ou a próxima abertura (null sem horário). */
export function nextBoundary(h: StoreHours | null | undefined, now = Date.now()): number | null {
  const cur = currentPeriod(h, now);
  if (cur === "sempre") return null;
  if (cur) return cur.end;
  return nextOpening(h, now)?.start ?? null;
}

/** A categoria aparece agora no cardápio? Escondida, nunca; com período, só dentro dele (horário de Brasília). */
export function categoryShown(c: { visible?: boolean; window?: { days: number[]; from: string; to: string } | null }, now = Date.now()): boolean {
  if (c.visible === false) return false;
  const w = c.window;
  if (!w) return true;
  for (const t of [now, now - DAY]) {
    const { ymd, dow } = spDay(t);
    if (!w.days.includes(dow)) continue;
    const start = at(ymd, w.from);
    let end = at(ymd, w.to);
    if (end <= start) end += DAY;
    if (now >= start && now < end) return true;
  }
  return false;
}

export const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** "Seg a Sex, 11:00 às 14:30" */
export function windowText(w: { days: number[]; from: string; to: string }) {
  const d = [...w.days].sort();
  const run = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const days = d.length === 7 ? "Todos os dias" : run ? `${WEEKDAY_SHORT[d[0]]} a ${WEEKDAY_SHORT[d[d.length - 1]]}` : d.map((x) => WEEKDAY_SHORT[x]).join(", ");
  return `${days}, ${w.from} às ${w.to}`;
}
