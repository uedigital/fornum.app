import { categoryShown } from "@/lib/hours";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getMenu } from "@/lib/data";
import { storeClock } from "@/lib/data/schedule";
import { coverOf, getFlags, logoOf } from "@/lib/data/flags";
import { Menu } from "./menu";

export const metadata: Metadata = { title: "Cardápio da Hugo’s Pizza" };

export default function CustomerMenuPage({ params }: PageProps<"/c/[loja]">) {
  return (
    <Suspense fallback={<p className="cx-loading">Carregando o cardápio…</p>}>
      <Loaded params={params} />
    </Suspense>
  );
}

async function Loaded({ params }: { params: Promise<{ loja: string }> }) {
  const { loja } = await params;
  await connection();
  // o cardápio salvo da loja, lido a cada visita: o que a loja esgota some na hora
  const [menu, clock, flags] = await Promise.all([getMenu(loja), storeClock(loja), getFlags(loja)]);
  const cats = menu.categories.filter((c) => categoryShown(c));
  const ids = new Set(cats.map((c) => c.id));
  return <Menu categories={cats} products={menu.products.filter((p) => ids.has(p.categoryId))} complements={menu.complements} pizzaRules={menu.pizzaRules} clock={clock} cover={coverOf(loja, flags)} logo={logoOf(loja, flags)} />;
}
