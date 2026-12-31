import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { diningOf, getFlags, setFlags } from "@/lib/data/flags";
import { getEmail, getRole } from "@/lib/role-header";
import { reqInfo } from "@/lib/session";
import { MAX_TABLES } from "@/lib/store-limits";
import { logAccess } from "@/lib/team";
import type { DiningSettings } from "@/lib/types";

const bad = (status: number, erro: string) => Response.json({ erro }, { status });
const on = (v: boolean) => (v ? "ligado" : "desligado");

/** Delivery, Retirada, mesas e taxa de serviço. Só o Administrador grava; fica no registro de acessos. */
export async function PUT(req: NextRequest) {
  if ((await getRole()) !== "admin") return bad(403, "Só o Administrador muda as formas de atendimento.");
  const b = (await req.json().catch(() => null)) as Partial<DiningSettings> | null;
  if (!b || [b.delivery, b.pickup, b.enabled, b.serviceFeeOn].some((v) => typeof v !== "boolean")) return bad(400, "Dados inválidos.");
  if (!b.delivery && !b.pickup) return bad(400, "Deixe ao menos Delivery ou Retirada ligado.");
  const { tables, serviceFeePct: pct } = b;
  if (!Number.isInteger(tables) || tables! < 1 || tables! > MAX_TABLES) return bad(400, `O número de mesas vai de 1 a ${MAX_TABLES}.`);
  if (typeof pct !== "number" || !(pct >= 1 && pct <= 20)) return bad(400, "A taxa de serviço vai de 1% a 20%.");
  const next: DiningSettings = { delivery: b.delivery!, pickup: b.pickup!, enabled: b.enabled!, tables: tables!, serviceFeeOn: b.serviceFeeOn!, serviceFeePct: pct };

  const store = await getCurrentStore();
  const was = diningOf(await getFlags(store.slug));
  const changes = [
    next.delivery !== was.delivery && `delivery ${on(next.delivery)}`,
    next.pickup !== was.pickup && `retirada ${on(next.pickup)}`,
    next.enabled !== was.enabled && `consumo local ${on(next.enabled)}`,
    next.tables !== was.tables && `mesas de ${was.tables} para ${next.tables}`,
    next.serviceFeeOn !== was.serviceFeeOn && `taxa de serviço ${next.serviceFeeOn ? "ligada" : "desligada"}`,
    next.serviceFeePct !== was.serviceFeePct && `taxa de serviço de ${was.serviceFeePct}% para ${next.serviceFeePct}%`,
  ].filter(Boolean);
  await setFlags(store.slug, { dining: next });
  if (changes.length) {
    const info = await reqInfo();
    await logAccess({ storeSlug: store.slug, userId: null, email: await getEmail(), action: "modo_alterado", detail: `atendimento: ${changes.join(", ")}`, ip: info.ip, userAgent: info.userAgent });
  }
  return Response.json({ ok: true, atendimento: next });
}
