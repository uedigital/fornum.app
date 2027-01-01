import { categoryShown } from "@/lib/hours";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getDelivery, getMenu, getStoreBySlug } from "@/lib/data";
import { autoDescription, autoTitle } from "@/lib/seo";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { menuUrl, storeBase } from "@/lib/store-url";
import { subdomainOf } from "@/lib/subdomain";
import { StoreInfo } from "./store-info";
import { storeClock } from "@/lib/data/schedule";
import { coverOf, diningOf, getFlags, logoOf, marketingOf } from "@/lib/data/flags";
import { rouletteOffer } from "@/lib/data/roulette";
import { Menu } from "./menu";

export async function generateMetadata({ params }: PageProps<"/c/[loja]">): Promise<Metadata> {
  const { loja } = await params;
  const [store, flags, h] = await Promise.all([getStoreBySlug(loja), getFlags(loja), headers()]);
  if (!store) return { title: "Cardápio" };
  const mk = marketingOf(flags);
  const city = flags.address?.city ?? store.city;
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = menuUrl(store.slug, subdomainOf(store.slug, flags), origin);
  const title = mk.seoTitle || autoTitle(store.name, city);
  const description = mk.seoDescription || autoDescription(store.name, city, flags.address, onlinePayOn(store), diningOf(flags));
  const cover = coverOf(loja, flags);
  const image = cover ? new URL(cover, storeBase(subdomainOf(store.slug, flags), origin)).toString() : undefined;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "pt_BR", url, siteName: store.name, title, description, ...(image ? { images: [{ url: image, width: 1600, height: 800, alt: store.name }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
    robots: { index: true, follow: true },
  };
}

export default function CustomerMenuPage({ params }: PageProps<"/c/[loja]">) {
  return (
    <Suspense fallback={<p className="cx-loading">Carregando o cardápio…</p>}>
      <Loaded params={params} />
    </Suspense>
  );
}

async function Loaded({ params }: { params: Promise<{ loja: string }> }) {
  const { loja } = await params;
  await connection();
  // o cardápio salvo da loja, lido a cada visita: o que a loja esgota some na hora
  const [menu, clock, flags, store, delivery, h, roulette] = await Promise.all([getMenu(loja), storeClock(loja), getFlags(loja), getStoreBySlug(loja), getDelivery(loja), headers(), rouletteOffer(loja)]);
  const cats = menu.categories.filter((c) => categoryShown(c));
  const ids = new Set(cats.map((c) => c.id));
  const products = menu.products.filter((p) => ids.has(p.categoryId));
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const cover = coverOf(loja, flags);
  const info = store ? (
    <StoreInfo
      store={store}
      online={onlinePayOn(store)}
      offers={diningOf(flags)}
      address={flags.address}
      hours={flags.hours}
      bands={delivery.bands}
      settings={delivery.settings}
      categories={cats}
      products={products}
      menuUrl={menuUrl(store.slug, subdomainOf(store.slug, flags), origin)}
      image={cover ? new URL(cover, storeBase(subdomainOf(store.slug, flags), origin)).toString() : null}
      instagram={marketingOf(flags).instagram}
    />
  ) : null;
  const city = flags.address?.city || store?.city || "";
  const uf = flags.address?.state || store?.state || "";
  const place = city ? (uf ? `${city}-${uf}` : city) : "";
  return <Menu place={place} roulette={roulette} info={info} categories={cats} products={products} complements={menu.complements} pizzaRules={menu.pizzaRules} clock={clock} cover={cover} logo={logoOf(loja, flags)} />;
}
