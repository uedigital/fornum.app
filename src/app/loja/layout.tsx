import { Suspense } from "react";
import { Account } from "@/components/account";
import { StoreNav } from "@/components/store-nav";
import { getCurrentStore, getDiningSettings } from "@/lib/data";
import { getRole } from "@/lib/role-header";
import "./loja.css";

async function Nav({ storeName, city, dining }: { storeName: string; city: string; dining: Awaited<ReturnType<typeof getDiningSettings>> }) {
  const role = await getRole();
  return <StoreNav storeName={storeName} city={city} dining={dining} role={role} account={<Account />} />;
}

export default async function StoreLayout({ children }: LayoutProps<"/loja">) {
  const [store, dining] = await Promise.all([getCurrentStore(), getDiningSettings()]);
  return (
    <div className="shell">
      <Suspense fallback={<StoreNav storeName={store.name} city={store.city} dining={dining} />}>
        <Nav storeName={store.name} city={store.city} dining={dining} />
      </Suspense>
      {children}
    </div>
  );
}
