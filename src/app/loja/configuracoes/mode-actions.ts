"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { setFlags } from "@/lib/data/flags";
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
