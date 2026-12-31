import { Suspense } from "react";
import { Account } from "@/components/account";
import { StoreNav } from "@/components/store-nav";
import { getCurrentStore, getDiningSettings } from "@/lib/data";
import { diningOf, type StoreFlags } from "@/lib/data/flags";
import { getRole } from "@/lib/role-header";
import "./loja.css";

async function Nav({ storeName, city, slug }: { storeName: string; city: string; slug: string }) {
  const [role, dining] = await Promise.all([getRole(), getDiningSettings()]);
  return <StoreNav storeName={storeName} city={city} slug={slug} dining={dining} role={role} account={<Account />} />;
}

export default async function StoreLayout({ children }: LayoutProps<"/loja">) {
  const store = await getCurrentStore();
  return (
    <div className="shell">
      <Suspense fallback={<StoreNav storeName={store.name} city={store.city} slug={store.slug} dining={diningOf({} as StoreFlags)} />}>
        <Nav storeName={store.name} city={store.city} slug={store.slug} />
      </Suspense>
      {children}
    </div>
  );
}
