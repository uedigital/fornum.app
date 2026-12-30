import type { Cents, DeliverySettings, DistanceBand } from "./types";

export type Quote =
  | { ok: true; distanceKm: number; band: DistanceBand; feeCents: Cents; payoutCents: Cents; balanceCents: Cents }
  | { ok: false; distanceKm: number; reason: "fora_do_raio" };

/** Acha a faixa pela distância da rota (loja → cliente). Faixas de 1 km, a primeira que cobre. */
export function findBand(bands: DistanceBand[], distanceKm: number): DistanceBand | null {
  const sorted = [...bands].sort((a, b) => a.upToKm - b.upToKm);
  return sorted.find((b) => distanceKm <= b.upToKm) ?? null;
}

export function quote(
  bands: DistanceBand[],
  settings: DeliverySettings,
  distanceKm: number,
  subtotalCents = 0,
): Quote {
  const band = distanceKm <= settings.maxRadiusKm ? findBand(bands, distanceKm) : null;
  if (!band) return { ok: false, distanceKm, reason: "fora_do_raio" };
  const free = settings.freeAboveCents !== null && subtotalCents >= settings.freeAboveCents;
  const feeCents = free ? 0 : band.customerFeeCents;
  return {
    ok: true,
    distanceKm,
    band,
    feeCents,
    payoutCents: band.courierPayoutCents,
    balanceCents: feeCents - band.courierPayoutCents,
  };
}

/**
 * Distância de exemplo. No sistema real vem da Directions API do Google Maps
 * (rota de carro da loja até o endereço), guardada em route_cache por endereço.
 */
export function mockRouteDistance(address: string): number {
  const a = address.trim().toLowerCase();
  if (!a) return 0;
  if (a.includes("campo bom")) return 11.8;
  if (a.startsWith("rua exemplo, 1200")) return 6.4;
  let h = 0;
  for (const ch of a) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Math.round(((h % 84) / 10 + 0.6) * 10) / 10; // 0,6 a 8,9 km
}

/** O que o cardápio responde quando a loja ainda não calcula a distância (sem Google Maps). O atendente diz o mesmo. */
export const SEM_ENTREGA = "A entrega ainda não está disponível nesta loja. Escolha retirar na loja.";
