// Regras puras da roleta (as mesmas que o servidor usa). Uso: node --experimental-strip-types scripts/fidelidade-teste/regras.mjs
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { applyPrize, averageCost, defaultRoulette, invalidRoulette, invalidSlices, pickSlice, prizeLabel, rouletteVisible, splitEven, weekStart } from "../../src/lib/loyalty.ts";

const ok = (name) => console.log("ok  ", name);
const d = defaultRoulette(700);
const slices = d.wheels.novo.slices;

assert.equal(d.enabled, false);
assert.equal(invalidRoulette(d), null);
assert.deepEqual(slices.map((s) => [prizeLabel(s), s.chance, s.minCents, s.days]), [["Entrega grátis", 49, 3000, 7], ["5% off", 30, 3000, 7], ["10% off", 20, 3000, 7], ["R$ 25 off", 1, 15000, 7]]);
ok("padrão: desligada, fatias sugeridas e somando 100%");

// todas as 100 possibilidades do sorteio dão exatamente a chance de cada fatia
const exact = slices.map(() => 0);
for (let n = 0; n < 100; n++) exact[pickSlice(slices, n)]++;
assert.deepEqual(exact, [49, 30, 20, 1]);
const hits = slices.map(() => 0);
for (let i = 0; i < 1000; i++) hits[pickSlice(slices, randomInt(100))]++;
hits.forEach((h, i) => assert.ok(Math.abs(h / 10 - slices[i].chance) <= 7, `fatia ${i}: ${h / 10}% de ${slices[i].chance}%`));
ok(`1000 sorteios ficam perto das chances (${hits.join(", ")})`);

assert.deepEqual(splitEven(slices.slice(0, 3)).map((s) => s.chance), [34, 33, 33]);
assert.equal(averageCost(slices), Math.round(0.49 * 700 + 0.3 * 150 + 0.2 * 300 + 0.01 * 2500));
assert.match(invalidSlices(slices.slice(0, 2)), /3 a 10/);
assert.match(invalidSlices(splitEven([...slices, ...slices, ...slices])), /3 a 10/);
assert.match(invalidSlices(slices.map((s) => ({ ...s, chance: 20 }))), /somar 100%/);
assert.match(invalidSlices(slices.map((s, i) => (i === 1 ? { ...s, value: 11 } : s))), /1% a 10%/);
ok("fatias: de 3 a 10, soma 100, desconto até 10%, chances por igual e custo médio");

const prize = { kind: "pct", value: 10, minCents: 3000, days: 7, costCents: 300, notOnPromo: false, pixOnly: false, categories: [] };
const ctx = { subtotalCents: 3996, feeCents: 800, delivery: true, hasPromo: false, categoryIds: ["bebidas"], method: "maquininha", onlinePay: true };
const got = (p, c = {}) => applyPrize({ ...prize, ...p }, { ...ctx, ...c });
assert.equal(got({}).cents, 399);
assert.equal(got({ kind: "frete" }).cents, 800);
assert.equal(got({ kind: "valor", value: 9000 }).cents, 3996);
assert.match(got({ minCents: 5000 }).reason, /a partir de/);
assert.match(got({ kind: "frete" }, { delivery: false }).reason, /para entrega/);
assert.match(got({ kind: "frete" }, { feeCents: 0 }).reason, /já é grátis/);
assert.match(got({ notOnPromo: true }, { hasPromo: true }).reason, /promoção/);
assert.match(got({ categories: ["doces"] }).reason, /um item de/);
assert.equal(got({ categories: ["doces", "bebidas"] }).cents, 399);
assert.match(got({ pixOnly: true }).reason, /Pix/);
assert.equal(got({ pixOnly: true }, { method: "pix" }).cents, 399);
assert.equal(got({ pixOnly: true }, { onlinePay: false }).cents, 399);
ok("validade do prêmio no pagamento, inclusive só no Pix");

// quarta 30/12/2026 15h de Brasília
const wed = Date.parse("2026-12-30T18:00:00Z");
assert.equal(new Date(weekStart(wed)).toISOString(), "2026-12-28T03:00:00.000Z");
assert.equal(new Date(weekStart(Date.parse("2027-01-04T02:59:00Z"))).toISOString(), "2026-12-28T03:00:00.000Z");
const on = { ...d, enabled: true, days: [3], weeklyCapCents: 1000 };
assert.equal(rouletteVisible(on, wed, 999), true);
assert.equal(rouletteVisible(on, wed, 1000), false);
assert.equal(rouletteVisible(on, wed + 86400_000, 0), false);
assert.equal(rouletteVisible({ ...on, enabled: false }, wed, 0), false);
ok("semana começa na segunda (Brasília), teto e dias");
