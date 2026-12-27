import { Suspense } from "react";
import type { Metadata } from "next";
import { getMenu } from "@/lib/data";
import { Menu } from "./menu";

export const metadata: Metadata = { title: "Cardápio da Hugo’s Pizza" };

export default async function CustomerMenuPage() {
  const menu = await getMenu();
  return (
    <Suspense fallback={<p className="cx-loading">Carregando o cardápio…</p>}>
      <Menu categories={menu.categories} products={menu.products} complements={menu.complements} pizzaRules={menu.pizzaRules} />
    </Suspense>
  );
}
