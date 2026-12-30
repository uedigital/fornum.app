import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { setFlags } from "@/lib/data/flags";
import { invalidCashback, type CashbackSettings } from "@/lib/loyalty";
import { getEmail, getRole } from "@/lib/role-header";
import { logAccess } from "@/lib/team";
import { fail } from "../../pagamentos/shared";

/** Grava cashback (só o Administrador) e registra quem mudou o quê. */
export async function PUT(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador muda a fidelização.");
  const b = (await req.json().catch(() => null)) as { cashback?: CashbackSettings } | null;
  const store = await getCurrentStore();
  const email = await getEmail();
  if (!b?.cashback) return fail(400, "Nada para salvar.");
  const s = b.cashback;
  const problem = invalidCashback(s);
  if (problem) return fail(400, problem);
  const cashback = { enabled: s.enabled, pct: s.pct, days: s.days, minOrderCents: s.minOrderCents };
  await setFlags(store.slug, { cashback });
  await logAccess({ storeSlug: store.slug, userId: null, email, action: "fidelizacao_alterada", detail: `cashback ${cashback.enabled ? `ligado, ${cashback.pct}%, ${cashback.days} dias` : "desligado"}`, ip: null, userAgent: null });
  return Response.json({ ok: true });
}
