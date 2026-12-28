"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { setFlags } from "@/lib/data/flags";
import { geocode, GeoError } from "@/lib/geo";
import { getRole } from "@/lib/role-header";
import type { DeliverySettings, DistanceBand } from "@/lib/types";

const cents = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100_000;

/** Taxas e repasses são preços: só o Administrador grava. Vale na hora para o cardápio e para o servidor. */
export async function salvarEntrega(bands: DistanceBand[], settings: DeliverySettings): Promise<{ erro?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador muda taxas e repasses." };
  if (!Array.isArray(bands) || bands.length < 1 || bands.length > 30) return { erro: "A tabela precisa ter de 1 a 30 faixas." };
  let prev = 0;
  for (const b of bands) {
    if (!Number.isInteger(b.upToKm) || b.upToKm <= prev || b.upToKm > 60) return { erro: "As faixas precisam crescer de km em km, até 60 km." };
    if (!Number.isInteger(b.etaMin) || b.etaMin < 5 || b.etaMin > 240) return { erro: `Tempo até ${b.upToKm} km: de 5 a 240 minutos.` };
    if (!cents(b.customerFeeCents) || !cents(b.courierPayoutCents)) return { erro: `Valores inválidos na faixa até ${b.upToKm} km.` };
    prev = b.upToKm;
  }
  const last = bands[bands.length - 1].upToKm;
  if (!(settings.maxRadiusKm > 0) || settings.maxRadiusKm > last) return { erro: `O raio máximo vai de 1 a ${last} km (a última faixa).` };
  if (!cents(settings.minOrderCents)) return { erro: "Pedido mínimo inválido." };
  if (settings.freeAboveCents !== null && (!cents(settings.freeAboveCents) || settings.freeAboveCents === 0)) return { erro: "Entrega grátis: informe um valor acima de zero ou desligue." };
  const clean = {
    bands: bands.map((b, i) => ({ id: `b${i + 1}`, upToKm: b.upToKm, etaMin: b.etaMin, customerFeeCents: b.customerFeeCents, courierPayoutCents: b.courierPayoutCents })),
    settings: { maxRadiusKm: settings.maxRadiusKm, minOrderCents: settings.minOrderCents, freeAboveCents: settings.freeAboveCents },
  };
  await setFlags((await getCurrentStore()).slug, { delivery: clean });
  revalidatePath("/loja", "layout");
  return {};
}

/** Ponto de saída das entregas: o endereço da loja no mapa. Só o Administrador. */
export async function salvarOrigem(address: string): Promise<{ erro?: string; formatted?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador muda o endereço da loja." };
  const a = address.trim().slice(0, 200);
  if (a.length < 8) return { erro: "Informe rua, número, bairro e cidade." };
  const store = await getCurrentStore();
  try {
    const p = await geocode(a, store.city);
    await setFlags(store.slug, { origin: p });
    revalidatePath("/loja/entrega");
    return { formatted: p.formatted };
  } catch (e) {
    return { erro: e instanceof GeoError ? e.message : "Não foi possível encontrar o endereço." };
  }
}
