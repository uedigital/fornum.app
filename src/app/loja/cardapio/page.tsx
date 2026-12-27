import { Suspense } from "react";
import type { Metadata } from "next";
import { getRole } from "@/lib/role-header";
import { can } from "@/lib/roles";
import { getCurrentStore, getMenu } from "@/lib/data";
import { MenuEditor } from "./menu-editor";

export const metadata: Metadata = { title: "Cardápio" };

async function Editor() {
  const [menu, store, role] = await Promise.all([getMenu(), getCurrentStore(), getRole()]);
  return <MenuEditor categories={menu.categories} products={menu.products} complements={menu.complements} pizzaRules={menu.pizzaRules} storeSlug={store.slug} canEdit={can.editPrices(role)} />;
}

export default function CardapioPage() {
  return (
    <main className="page">
      <Suspense fallback={<p className="muted">Carregando o cardápio…</p>}>
        <Editor />
      </Suspense>
    </main>
  );
}
