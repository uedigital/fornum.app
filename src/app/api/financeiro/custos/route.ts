import type { NextRequest } from "next/server";
import { setFinanceSettings } from "@/lib/data/finance";
import { cardFeePct, type CardTier, type FinanceSettings } from "@/lib/data/flags";
import { adminOnly, bad } from "../shared";

const cents = (v: unknown) => Math.max(0, Math.min(100_000_000, Math.round(Number(v) || 0)));
const pct = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round((Number(v) || 0) * 100) / 100));

const tiers = (v: unknown): CardTier[] => {
  if (!Array.isArray(v)) return [];
  const out = v.slice(0, 8).map((t: Partial<CardTier>, i) => ({ fromCents: i === 0 ? 0 : cents(t?.fromCents), debitPct: pct(t?.debitPct, 30), creditPct: pct(t?.creditPct, 30) }));
  return out.sort((a, b) => a.fromCents - b.fromCents);
};

/** Custos fixos do mês e metas (taxa média, imposto, lucro desejado). */
export async function PUT(req: NextRequest) {
  const who = await adminOnly(req);
  if ("error" in who) return who.error;
  const b = (await req.json().catch(() => null)) as Partial<FinanceSettings> | null;
  if (!b) return bad(400, "Dados inválidos.");
  const n = b.pizzasPerMonth === null || b.pizzasPerMonth === undefined ? null : Math.round(Number(b.pizzasPerMonth));
  const s: FinanceSettings = {
    rentCents: cents(b.rentCents), powerCents: cents(b.powerCents), internetCents: cents(b.internetCents),
    proLaboreCents: cents(b.proLaboreCents), salariesCents: cents(b.salariesCents), otherCents: cents(b.otherCents),
    pizzasPerMonth: n !== null && n > 0 && n < 1_000_000 ? n : null,
    paymentFeePct: 0,
    cardTiers: tiers(b.cardTiers),
    cardPixPct: pct(b.cardPixPct, 30), voucherPct: pct(b.voucherPct, 30),
    mixDebitPct: pct(b.mixDebitPct, 100), mixCreditPct: pct(b.mixCreditPct, 100), mixPixPct: pct(b.mixPixPct, 100), mixVoucherPct: pct(b.mixVoucherPct, 100),
    feesVersion: 2,
    mpCreditPct: pct(b.mpCreditPct, 30), mpPixPct: pct(b.mpPixPct, 30), ifoodFeePct: pct(b.ifoodFeePct, 40), food99FeePct: pct(b.food99FeePct, 40),
    taxPct: pct(b.taxPct, 40), resaleTaxPct: pct(b.resaleTaxPct, 40), profitPct: pct(b.profitPct ?? 20, 60),
    resaleCategoryIds: Array.isArray(b.resaleCategoryIds) ? b.resaleCategoryIds.filter((x) => typeof x === "string").slice(0, 50) : null,
  };
  if (!s.cardTiers.length) return bad(400, "Informe ao menos uma faixa de taxas da maquininha.");
  if (Math.round(s.mixDebitPct + s.mixCreditPct + s.mixPixPct + s.mixVoucherPct) !== 100) return bad(400, "Débito, crédito, Pix e vale na maquininha precisam somar 100%.");
  s.paymentFeePct = Math.round(Math.max(cardFeePct(s), s.mpCreditPct, s.mpPixPct) * 100) / 100;
  if (s.paymentFeePct + Math.max(s.taxPct, s.resaleTaxPct) + s.profitPct >= 90) return bad(400, "Taxa, imposto e lucro somados passam de 90% da venda.");
  await setFinanceSettings(who.store.slug, s);
  return Response.json({ ok: true, custos: s });
}
