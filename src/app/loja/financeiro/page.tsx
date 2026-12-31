import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCurrentStore, getMenu } from "@/lib/data";
import { expenseCategories, getFinanceSettings, listIngredients, listInvoices, listRecipes, monthTotals, pizzasLast30, resaleCategories } from "@/lib/data/finance";
import { cardFeePct } from "@/lib/data/flags";
import { FinanceView } from "./finance-view";

export const metadata: Metadata = { title: "Financeiro" };

/** Mês atual no horário de Brasília (AAAA-MM). */
function thisMonth() {
  const now = new Date(Date.now() - 3 * 3600_000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}
function shift(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function Loaded({ searchParams }: { searchParams: Promise<{ mes?: string; aba?: string }> }) {
  await connection();
  const sp = await searchParams;
  const current = thisMonth();
  // qualquer mês de 2024 até dois anos à frente (os futuros ficam vazios até ter venda e nota)
  const maxYear = Number(current.slice(0, 4)) + 2;
  const ok = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(sp.mes ?? "");
  const month = ok && Number(ok[1]) >= 2024 && Number(ok[1]) <= maxYear ? sp.mes! : current;
  const prevMonth = shift(month, -1);
  const store = await getCurrentStore();
  const [settings, menu, ingredients, recipes, invoices] = await Promise.all([
    getFinanceSettings(store.slug), getMenu(store.slug), listIngredients(store.slug), listRecipes(store.slug), listInvoices(store.slug, month),
  ]);
  const pizzaIds = new Set(menu.products.filter((p) => p.isPizza).map((p) => p.id));
  const comboPizzas = new Map(menu.products.filter((p) => p.combo).map((p) => [p.id, p.combo!.pizzas]));
  // revenda (bebidas): imposto menor; no combo, a parte do refri vale o preço médio das bebidas
  const resaleCats = resaleCategories(settings, menu.categories);
  const drinks = menu.products.filter((p) => resaleCats.has(p.categoryId));
  const resaleIds = new Set(drinks.map((p) => p.id));
  const avgDrink = drinks.length ? drinks.reduce((t, p) => t + p.priceCents, 0) / drinks.length : 0;
  const comboDrink = new Map(menu.products.filter((p) => p.combo && p.combo.drinks > 0).map((p) => [p.id, Math.round(p.combo!.drinks * avgDrink)]));
  const [totals, prev, sold] = await Promise.all([
    monthTotals(store.slug, month, settings, resaleIds, comboDrink),
    monthTotals(store.slug, prevMonth, settings, resaleIds, comboDrink),
    pizzasLast30(store.slug, pizzaIds, comboPizzas),
  ]);
  // taxa usada no preço sugerido: a que de fato saiu nas vendas (este mês e o anterior); sem vendas, a da maquininha
  // sem o iFood e a 99Food: o preço sugerido é o do cardápio próprio, a comissão de lá não entra
  const sales = totals.salesCents + prev.salesCents - totals.ifoodSalesCents - prev.ifoodSalesCents - totals.food99SalesCents - prev.food99SalesCents;
  const feePct = sales > 0 ? Math.round(((totals.feesCents + prev.feesCents - totals.ifoodFeesCents - prev.ifoodFeesCents - totals.food99FeesCents - prev.food99FeesCents) / sales) * 10000) / 100 : Math.round(cardFeePct(settings, prev.salesCents) * 100) / 100;
  return (
    <FinanceView
      feeFromSales={sales > 0}
      key={month}
      tab={sp.aba ?? "resultado"}
      years={Array.from({ length: maxYear - 2024 + 1 }, (_, i) => 2024 + i)}
      current={current}
      month={month}
      totals={totals}
      prev={prev}
      categories={expenseCategories()}
      invoices={invoices}
      settings={{ ...settings, paymentFeePct: feePct }}
      sold30={sold}
      ingredients={ingredients}
      recipes={recipes}
      products={menu.products.filter((p) => !p.combo).map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, promoPriceCents: p.promoPriceCents, isPizza: p.isPizza, categoryId: p.categoryId }))}
      menuCategories={menu.categories.map((c) => ({ id: c.id, name: c.name }))}
      resaleCategoryIds={[...resaleCats]}
    />
  );
}

export default function FinanceiroPage(props: PageProps<"/loja/financeiro">) {
  return (
    <main className="page">
      <Suspense fallback={<p className="muted">Carregando o financeiro…</p>}>
        <Loaded searchParams={props.searchParams as Promise<{ mes?: string; aba?: string }>} />
      </Suspense>
    </main>
  );
}
