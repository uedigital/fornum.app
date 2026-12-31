import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDelivery, getStoreBySlug } from "@/lib/data";
import { diningOf, getFlags, marketingOf } from "@/lib/data/flags";
import { MarketingTags } from "@/components/marketing-tags";
import { onlinePayOn } from "@/lib/payments/mercadopago";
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
  // a credencial do Mercado Pago é lida a cada visita, não no build
  await connection();
  const store = await getStoreBySlug(loja);
  if (!store) notFound();
  const [{ bands, settings }, flags] = await Promise.all([getDelivery(store.slug), getFlags(store.slug)]);
  const mk = marketingOf(flags);
  return (
    <div className="cx" style={{ ["--store-accent" as string]: store.accent }}>
      <MarketingTags slug={store.slug} storeName={store.name} metaPixelId={mk.metaPixelId} tiktokPixelId={mk.tiktokPixelId} gtmId={mk.gtmId} />
      <CartProvider offers={{ delivery: diningOf(flags).delivery, pickup: diningOf(flags).pickup }} store={store} bands={bands} settings={settings} online={onlinePayOn(store)}>
        <CustomerProvider storeSlug={store.slug} storeName={store.name}>{children}</CustomerProvider>
      </CartProvider>
    </div>
  );
}

export async function generateStaticParams() {
  return [{ loja: "hugos-pizza" }];
}
