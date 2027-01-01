import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { coverPhoto, logoPhoto } from "@/lib/img";
import { addressLine, coverOf, getFlags, logoOf, marketingOf, publicSub } from "@/lib/data/flags";
import { storeClock } from "@/lib/data/schedule";
import { bioUrl, menuUrl } from "@/lib/store-url";
import { subdomainOf } from "@/lib/subdomain";
import { MarketingTags } from "@/components/marketing-tags";
import { MadeWith } from "../../c/[loja]/made-with";
import "../../c/[loja]/cliente.css";

export async function generateMetadata({ params }: PageProps<"/b/[loja]">): Promise<Metadata> {
  const { loja } = await params;
  const [store, h, sub] = await Promise.all([getStoreBySlug(loja), headers(), publicSub(loja)]);
  if (!store) return { title: "Links" };
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  // página de links: não concorre com o cardápio no Google
  return { title: { absolute: `${store.name}: peça pelo cardápio` }, description: `Cardápio, WhatsApp e endereço da ${store.name}.`, alternates: { canonical: bioUrl(store.slug, sub, origin) }, robots: { index: false, follow: true } };
}

export default function BioPage({ params, searchParams }: PageProps<"/b/[loja]">) {
  return (
    <Suspense fallback={<div className="cx"><p className="cx-loading">Carregando…</p></div>}>
      <Bio params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Bio({ params, searchParams }: { params: Promise<{ loja: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { loja } = await params;
  await connection();
  const [store, flags, clock, sp, h] = await Promise.all([getStoreBySlug(loja), getFlags(loja), storeClock(loja), searchParams, headers()]);
  if (!store) notFound();
  const mk = marketingOf(flags);
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  // origem: a que veio no link da bio (ex.: ?utm_source=tiktok), senão Instagram, bio
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 80) : undefined);
  const order = new URL(menuUrl(store.slug, subdomainOf(store.slug, flags), origin));
  order.searchParams.set("utm_source", pick("utm_source") ?? "instagram");
  order.searchParams.set("utm_medium", pick("utm_medium") ?? "bio");
  if (pick("utm_campaign")) order.searchParams.set("utm_campaign", pick("utm_campaign")!);
  const wa = store.whatsapp.replace(/\D/g, "");
  const where = flags.address ? addressLine(flags.address) : store.address;
  const logo = logoOf(loja, flags);
  const cover = coverOf(loja, flags);
  const status = clock.open ? "Aberta agora" : clock.manual?.state === "closed" ? "Pausada agora" : "Fechada agora";
  const links: { label: string; url: string; primary?: boolean }[] = [
    { label: clock.open ? "Fazer pedido" : "Ver o cardápio", url: order.toString(), primary: true },
    ...(wa ? [{ label: "Falar no WhatsApp", url: `https://wa.me/55${wa}` }] : []),
    ...(mk.instagram ? [{ label: "Instagram", url: `https://www.instagram.com/${mk.instagram}` }] : []),
    ...(where ? [{ label: "Como chegar", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.name}, ${where}`)}` }] : []),
    ...mk.bioLinks,
  ];
  return (
    <div className="cx cx-bio" style={{ ["--store-accent" as string]: store.accent }}>
      <MarketingTags slug={store.slug} storeName={store.name} metaPixelId={mk.metaPixelId} tiktokPixelId={mk.tiktokPixelId} gtmId={mk.gtmId} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {cover ? <img className="cx-cover cx-cover--img" alt="" width={1600} height={800} fetchPriority="high" {...coverPhoto(cover)} /> : <div className="cx-cover" aria-hidden="true" />}
      <main className="cx-bio-main">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img className="cx-logo cx-logo--img" alt={`Logo da ${store.name}`} width={160} height={160} {...logoPhoto(logo)} /> : <span className="cx-logo" aria-hidden="true">{store.name.slice(0, 1)}</span>}
        <h1>{store.name}</h1>
        <p className="cx-bio-sub">{status}{where ? `. ${where}` : ""}</p>
        <ul className="cx-bio-links">
          {links.map((l) => (
            <li key={l.label + l.url}>
              <a className={l.primary ? "cx-cta" : "cx-bio-link"} href={l.url} {...(l.primary ? {} : { target: "_blank", rel: "noopener" })}>{l.label}</a>
            </li>
          ))}
        </ul>
      </main>
      <MadeWith slug={store.slug} />
    </div>
  );
}
