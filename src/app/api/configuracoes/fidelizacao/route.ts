import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { setFlags } from "@/lib/data/flags";
import { drawSlice } from "@/lib/data/roulette";
import { invalidCashback, invalidRoulette, invalidSlices, prizeLabel, type CashbackSettings, type RouletteSettings, type Slice } from "@/lib/loyalty";
import { getEmail, getRole } from "@/lib/role-header";
import { logAccess } from "@/lib/team";
import { fail } from "../../pagamentos/shared";

/** Grava cashback ou roleta (só o Administrador) e registra quem mudou o quê. */
export async function PUT(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador muda a fidelização.");
  const b = (await req.json().catch(() => null)) as { cashback?: CashbackSettings; roulette?: RouletteSettings } | null;
  const store = await getCurrentStore();
  const email = await getEmail();
  const log = (detail: string) => logAccess({ storeSlug: store.slug, userId: null, email, action: "fidelizacao_alterada", detail, ip: null, userAgent: null });
  if (b?.cashback) {
    const s = b.cashback;
    const problem = invalidCashback(s);
    if (problem) return fail(400, problem);
    const cashback = { enabled: s.enabled, pct: s.pct, days: s.days, minOrderCents: s.minOrderCents };
    await setFlags(store.slug, { cashback });
    await log(`cashback ${cashback.enabled ? `ligado, ${cashback.pct}%, ${cashback.days} dias` : "desligado"}`);
    return Response.json({ ok: true });
  }
  if (b?.roulette) {
    const r = b.roulette;
    const problem = invalidRoulette(r);
    if (problem) return fail(400, problem);
    // só os campos conhecidos vão para o banco
    const slice = (s: Slice): Slice => ({ id: String(s.id).slice(0, 20), kind: s.kind, value: s.kind === "frete" ? 0 : s.value, chance: s.chance, minCents: s.minCents, days: s.days, costCents: s.costCents });
    const wheel = (w: RouletteSettings["wheels"]["novo"]) => ({ enabled: w.enabled, slices: w.slices.map(slice) });
    const roulette: RouletteSettings = {
      enabled: r.enabled, autoOpen: r.autoOpen, autoOpenSeconds: r.autoOpenSeconds, spinAgain: r.spinAgain, spinAgainDays: r.spinAgainDays,
      weeklyCapCents: r.weeklyCapCents, days: [...new Set(r.days)].sort(), notOnPromo: r.notOnPromo, pixOnly: r.pixOnly, categories: r.categories,
      showOnCounter: r.showOnCounter, showChances: r.showChances, importedCountAsCustomer: r.importedCountAsCustomer, withCashback: r.withCashback,
      wheels: { novo: wheel(r.wheels.novo), cliente: wheel(r.wheels.cliente) },
    };
    await setFlags(store.slug, { roulette });
    await log(`roleta ${roulette.enabled ? "ligada" : "desligada"}`);
    return Response.json({ ok: true });
  }
  return fail(400, "Nada para salvar.");
}

/** "Testar giro" do painel: segue as chances da tela e não grava nem gera prêmio. */
export async function POST(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador testa a roleta.");
  const b = (await req.json().catch(() => null)) as { slices?: Slice[] } | null;
  const problem = invalidSlices(b?.slices ?? []);
  if (problem) return fail(400, problem);
  const index = drawSlice(b!.slices!);
  return Response.json({ index, label: prizeLabel(b!.slices![index]) });
}
