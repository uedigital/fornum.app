import type { Metadata } from "next";
import { getCurrentStore, getMenu } from "@/lib/data";
import { MenuEditor } from "./menu-editor";

export const metadata: Metadata = { title: "Cardápio" };

export default async function CardapioPage() {
  const [menu, store] = await Promise.all([getMenu(), getCurrentStore()]);
  return (
    <main className="page">
      <MenuEditor categories={menu.categories} products={menu.products} complements={menu.complements} pizzaRules={menu.pizzaRules} storeSlug={store.slug} />
    </main>
  );
}
