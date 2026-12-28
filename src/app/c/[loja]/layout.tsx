import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDelivery, getStoreBySlug } from "@/lib/data";
import { CartProvider } from "./cart";
import { CustomerProvider } from "./customer";
import "./cliente.css";

export default function CustomerLayout({ children, params }: LayoutProps<"/c/[loja]">) {
  // a tabela de entrega é lida a cada visita (a loja pode ter mudado a taxa agora)
  return (
    <Suspense fallback={<div className="cx"><p className="cx-loading">Carregando…</p></div>}>
      <Loaded params={params}>{children}</Loaded>
    </Suspense>
  );
}

async function Loaded({ children, params }: { children: React.ReactNode; params: Promise<{ loja: string }> }) {
  const { loja } = await params;
  const store = await getStoreBySlug(loja);
  if (!store) notFound();
  const { bands, settings } = await getDelivery(store.slug);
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
