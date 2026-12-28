"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { setFlags } from "@/lib/data/flags";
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
