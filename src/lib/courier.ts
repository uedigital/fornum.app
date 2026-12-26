import type { Cents, Courier, CourierPayRule, ShiftCourier } from "./types";

export interface CourierClosing {
  deliveries: number;
  dailyCents: Cents;
  payoutsCents: Cents;
  /** o que o motoboy tem a receber no turno */
  dueCents: Cents;
  /** quanto o mínimo garantido completou (0 se não precisou) */
  minimumTopUpCents: Cents;
  cashReceivedCents: Cents;
  /** positivo: loja paga ao motoboy; negativo: motoboy devolve à loja */
  settlementCents: Cents;
}

/** Regra: recebe o maior entre (diária + repasses) e o mínimo garantido. O dinheiro recebido nas entregas entra no acerto. */
export function closeCourier(rule: CourierPayRule, courier: Courier, row: ShiftCourier): CourierClosing {
  const dailyCents = courier.dailyCents ?? rule.dailyCents;
  const minimumCents = courier.minimumCents ?? rule.minimumCents;
  const payoutsCents = row.deliveries.reduce((s, d) => s + d.payoutCents, 0);
  const base = dailyCents + payoutsCents;
  const dueCents = Math.max(base, minimumCents);
  return {
    deliveries: row.deliveries.length,
    dailyCents,
    payoutsCents,
    dueCents,
    minimumTopUpCents: dueCents - base,
    cashReceivedCents: row.cashReceivedCents,
    settlementCents: dueCents - row.cashReceivedCents,
  };
}
