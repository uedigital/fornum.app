import { StoreNav } from "@/components/store-nav";
import { getCurrentStore } from "@/lib/data";
import "./loja.css";

export default async function StoreLayout({ children }: LayoutProps<"/loja">) {
  const store = await getCurrentStore();
  return (
    <div className="shell">
      <StoreNav storeName={store.name} city={store.city} />
      {children}
    </div>
  );
}
