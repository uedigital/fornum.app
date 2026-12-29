import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getCurrentStore, getMenu } from "@/lib/data";
import { expenseCategories, getFinanceSettings, listIngredients, listInvoices, listRecipes, monthTotals, pizzasLast30, resaleCategories } from "@/lib/data/finance";
import { FinanceView } from "./finance-view";

export const metadata: Metadata = { title: "Financeiro" };

/** Os últimos 6 meses, do mais antigo ao atual (horário de Brasília). */
function lastMonths(n: number) {
  const now = new Date(Date.now() - 3 * 3600_000);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

async function Loaded({ searchParams }: { searchParams: Promise<{ mes?: string; aba?: string }> }) {
  await connection();
  const sp = await searchParams;
  const months = lastMonths(6);
  const month = months.includes(sp.mes ?? "") ? sp.mes! : months[months.length - 1];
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
    monthTotals(store.slug, months[months.indexOf(month) - 1] ?? month, settings, resaleIds, comboDrink),
    pizzasLast30(store.slug, pizzaIds, comboPizzas),
  ]);
  return (
    <FinanceView
      key={month}
      tab={sp.aba ?? "resultado"}
      months={months}
      month={month}
      totals={totals}
      prev={months.indexOf(month) > 0 ? prev : null}
      categories={expenseCategories()}
      invoices={invoices}
      settings={settings}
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
