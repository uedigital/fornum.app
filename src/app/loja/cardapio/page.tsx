import { publicSub } from "@/lib/data/flags";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getRole } from "@/lib/role-header";
import { can } from "@/lib/roles";
import { getCurrentStore, getMenu } from "@/lib/data";
import { menuVersion } from "@/lib/data/menu";
import { MenuEditor } from "./menu-editor";

export const metadata: Metadata = { title: "Cardápio" };

async function Editor() {
  const [menu, store, role] = await Promise.all([getMenu(), getCurrentStore(), getRole()]);
  // lida depois do cardápio: a leitura pode gravar um ajuste pendente e mudar a versão
  const version = await menuVersion(store.slug);
  return <MenuEditor version={version} categories={menu.categories} products={menu.products} complements={menu.complements} pizzaRules={menu.pizzaRules} storeSlug={store.slug} storeSub={await publicSub(store.slug)} canEdit={can.editPrices(role)} />;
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
