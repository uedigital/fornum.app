import { notFound } from "next/navigation";
import { getDelivery, getStoreBySlug } from "@/lib/data";
import { CartProvider } from "./cart";
import { CustomerProvider } from "./customer";
import "./cliente.css";

export default async function CustomerLayout({ children, params }: LayoutProps<"/c/[loja]">) {
  const { loja } = await params;
  const store = await getStoreBySlug(loja);
  if (!store) notFound();
  const { bands, settings } = await getDelivery();
  return (
    <div className="cx" style={{ ["--store-accent" as string]: store.accent }}>
      <CartProvider store={store} bands={bands} settings={settings}>
        <CustomerProvider storeSlug={store.slug} storeName={store.name}>{children}</CustomerProvider>
      </CartProvider>
    </div>
  );
}

export async function generateStaticParams() {
  return [{ loja: "hugos-pizza" }];
}
