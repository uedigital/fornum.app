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
