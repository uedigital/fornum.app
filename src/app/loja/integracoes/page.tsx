import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getCurrentStore, getMenu } from "@/lib/data";
import { getFlags, marketingOf } from "@/lib/data/flags";
import { ordersBySource } from "@/lib/data/orders";
import { ensureRetryJob, recentConversions, TOKEN_KEY } from "@/lib/data/conversions";
import { getSecret, secretsPlace } from "@/lib/data/secrets";
import { ifoodOn } from "@/lib/ifood/client";
import { ensureIfoodJob } from "@/lib/ifood/events";
import { getIfoodLink, ifoodErrors, ifoodStatus } from "@/lib/ifood/stores";
import { autoDescription, autoTitle } from "@/lib/seo";
import { linkCodes } from "@/lib/short-link";
import { bioUrl, menuUrl, storeBase } from "@/lib/store-url";
import { Card } from "./card";
import { IfoodPanel } from "./ifood-panel";
import { IntegrationsForm } from "./integrations-form";

export const metadata: Metadata = { title: "Integrações" };

const BLOCKS = [
  { id: "apps", label: "Apps de delivery" },
  { id: "anuncios", label: "Anúncios e medição" },
  { id: "catalogo", label: "Catálogo e links" },
  { id: "google", label: "Google" },
];

async function Ifood() {
  await connection();
  const store = await getCurrentStore();
  const [link, menu, flags] = await Promise.all([getIfoodLink(store.slug), getMenu(store.slug), getFlags(store.slug)]);
  const [status, errors, job] = await Promise.all([link ? ifoodStatus(link.merchantId) : null, ifoodErrors(store.slug), ensureIfoodJob()]);
  // o mesmo código que o pedido do iFood procura (lib/ifood/map.ts)
  const codes = linkCodes(menu.products);
  const categories = [...menu.categories]
    .sort((a, b) => a.position - b.position)
    .map((c) => ({ id: c.id, name: c.name, products: menu.products.filter((p) => p.categoryId === c.id).map((p) => ({ id: p.id, name: p.name, code: codes.get(p.id)! })) }))
    .filter((c) => c.products.length);
  return <IfoodPanel credentials={ifoodOn()} link={link} status={status} errors={errors} job={job} steps={flags.ifoodSteps ?? {}} categories={categories} />;
}

async function Marketing() {
  await connection();
  const store = await getCurrentStore();
  const [flags, sources, menu, h] = await Promise.all([getFlags(store.slug), ordersBySource(store.slug, 30), getMenu(store.slug), headers()]);
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const city = flags.address?.city ?? store.city;
  const [meta, tiktok, rows, retry, place] = await Promise.all([
    getSecret(store.slug, TOKEN_KEY.meta).then(Boolean, () => false),
    getSecret(store.slug, TOKEN_KEY.tiktok).then(Boolean, () => false),
    recentConversions(store.slug),
    ensureRetryJob(),
    secretsPlace(),
  ]);
  return (
    <IntegrationsForm
      conversions={{ meta, tiktok, rows, retry, place }}
      initial={marketingOf(flags)}
      menuUrl={menuUrl(store.slug, origin)}
      bioUrl={bioUrl(store.slug, origin)}
      feedUrl={`${storeBase(store.slug, origin)}/feed/${store.slug}/catalogo.xml`}
      feedReady={menu.products.some((p) => p.imageUrl)}
      sources={sources}
      storeName={store.name}
      autoTitle={autoTitle(store.name, city)}
      autoDescription={autoDescription(store.name, city, flags.address)}
    />
  );
}

export default function IntegracoesPage() {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Integrações</h1>
          <p>Ligue a loja aos apps de delivery, aos anúncios e ao Google. Siga os passos de cada cartão.</p>
        </div>
      </div>
      <nav className="int-nav" aria-label="Atalhos desta página">
        {BLOCKS.map((b) => <a key={b.id} className="btn btn--sm" href={`#${b.id}`}>{b.label}</a>)}
      </nav>

      <section className="panel settings-section int-anchor" id="apps" aria-labelledby="apps-t">
        <h2 id="apps-t">Apps de delivery</h2>
        <Suspense fallback={<p className="muted">Carregando o iFood…</p>}>
          <Ifood />
        </Suspense>
        <div className="fin-grid">
          <Card title="99Food" brands={["99food"]} state="breve">
            <p className="muted">Os pedidos da 99Food vão entrar no mesmo quadro de pedidos da loja.</p>
          </Card>
          <Card title="Keeta" brands={["keeta"]} state="breve">
            <p className="muted">Os pedidos da Keeta vão entrar no mesmo quadro de pedidos da loja.</p>
          </Card>
        </div>
      </section>

      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Marketing />
      </Suspense>
    </main>
  );
}
