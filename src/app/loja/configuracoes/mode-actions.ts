"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { addressLine, setFlags, type StoreAddress } from "@/lib/data/flags";
import { geocode, GeoError, mapsOn } from "@/lib/geo";
import { invalidHours, type Scheduling, type StoreHours } from "@/lib/hours";
import { authRequired, supabaseEnv } from "@/lib/supabase/env";
import { reqInfo, requireRole } from "@/lib/session";
import { logAccess } from "@/lib/team";

/** Liga ou desliga os pedidos de exemplo. Só o Administrador. */
export async function mudarModo(demo: boolean): Promise<{ demo: boolean }> {
  // sem login configurado (só rodando local) vale como Administrador
  if (!supabaseEnv() && !authRequired()) {
    await setFlags((await getCurrentStore()).slug, { demo });
  } else {
    const s = await requireRole("admin");
    await setFlags(s.storeSlug, { demo });
    const info = await reqInfo();
    await logAccess({ storeSlug: s.storeSlug, userId: s.user.id, email: s.member.email, action: "modo_alterado", detail: demo ? "pedidos de exemplo ligados" : "só pedidos reais", ip: info.ip, userAgent: info.userAgent });
  }
  revalidatePath("/loja", "layout");
  return { demo };
}

/** Grava o horário de funcionamento e o agendamento. Só o Administrador. */
export async function salvarHorarios(hours: StoreHours, scheduling: Scheduling): Promise<{ erro?: string }> {
  const problem = invalidHours(hours);
  if (problem) return { erro: problem };
  if (typeof scheduling?.enabled !== "boolean" || !Number.isInteger(scheduling.perSlot) || scheduling.perSlot < 1 || scheduling.perSlot > 50) {
    return { erro: "Pedidos por intervalo vai de 1 a 50." };
  }
  const patch = { hours: { days: hours.days.map((d) => ({ open: d.open, from: d.from, to: d.to })) }, scheduling: { enabled: scheduling.enabled, perSlot: scheduling.perSlot } };
  if (!supabaseEnv() && !authRequired()) {
    await setFlags((await getCurrentStore()).slug, patch);
  } else {
    const s = await requireRole("admin");
    await setFlags(s.storeSlug, patch);
    const info = await reqInfo();
    await logAccess({ storeSlug: s.storeSlug, userId: s.user.id, email: s.member.email, action: "modo_alterado", detail: `horários e agendamento (${scheduling.enabled ? `ligado, ${scheduling.perSlot} por intervalo` : "desligado"})`, ip: info.ip, userAgent: info.userAgent });
  }
  revalidatePath("/loja", "layout");
  return {};
}

/** Endereço completo da loja. Também é o ponto de saída das rotas de entrega. Só o Administrador. */
export async function salvarEndereco(a: StoreAddress): Promise<{ erro?: string; aviso?: string }> {
  const t = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const clean: StoreAddress = {
    street: t(a?.street, 100), number: t(a?.number, 10), complement: t(a?.complement, 60), district: t(a?.district, 60),
    city: t(a?.city, 60), state: t(a?.state, 2).toUpperCase(), cep: t(a?.cep, 9).replace(/\D/g, ""),
  };
  if (clean.street.length < 3 || !clean.number || clean.district.length < 2 || clean.city.length < 2) return { erro: "Preencha rua, número, bairro e cidade." };
  if (!/^[A-Z]{2}$/.test(clean.state)) return { erro: "Informe a sigla do estado, como RS." };
  if (clean.cep.length !== 8) return { erro: "O CEP tem 8 números." };
  clean.cep = `${clean.cep.slice(0, 5)}-${clean.cep.slice(5)}`;
  const store = await getCurrentStore();
  let slug = store.slug;
  if (supabaseEnv() || authRequired()) slug = (await requireRole("admin")).storeSlug;
  // localiza no mapa agora; sem a chave do Google, fica para quando ela entrar
  let origin = null;
  let aviso: string | undefined;
  if (mapsOn()) {
    try {
      origin = await geocode(addressLine(clean), "");
    } catch (e) {
      return { erro: e instanceof GeoError ? `${e.message} (endereço da loja)` : "Não foi possível localizar o endereço." };
    }
  } else aviso = "Endereço salvo. Ele será localizado no mapa assim que a chave do Google Maps entrar.";
  await setFlags(slug, { address: clean, origin });
  revalidatePath("/loja", "layout");
  return { aviso };
}
