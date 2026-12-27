import { Suspense } from "react";
import { Account } from "@/components/account";
import { StoreNav } from "@/components/store-nav";
import { getCurrentStore, getDining } from "@/lib/data";
import "./loja.css";

export default async function StoreLayout({ children }: LayoutProps<"/loja">) {
  const [store, dining] = await Promise.all([getCurrentStore(), getDining()]);
  return (
    <div className="shell">
      <StoreNav storeName={store.name} city={store.city} dining={dining.settings} account={<Suspense fallback={null}><Account /></Suspense>} />
      {children}
    </div>
  );
}
