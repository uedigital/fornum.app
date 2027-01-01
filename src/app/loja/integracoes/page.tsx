import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getCurrentStore, getMenu } from "@/lib/data";
import { diningOf, getFlags, marketingOf } from "@/lib/data/flags";
import { ordersBySource } from "@/lib/data/orders";
import { ensureRetryJob, recentConversions, TOKEN_KEY } from "@/lib/data/conversions";
import { getSecret, secretsPlace } from "@/lib/data/secrets";
import { odOn } from "@/lib/delivery-apps/config";
import { ensureOdJob } from "@/lib/delivery-apps/events";
import { eventErrors, getLink } from "@/lib/delivery-apps/stores";
import { ifoodOn } from "@/lib/ifood/client";
import { ensureIfoodJob } from "@/lib/ifood/events";
import { getIfoodLink, ifoodErrors, ifoodStatus } from "@/lib/ifood/stores";
import { autoDescription, autoTitle } from "@/lib/seo";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { linkCodes } from "@/lib/short-link";
import { bioUrl, menuUrl, storeBase } from "@/lib/store-url";
import { subdomainOf } from "@/lib/subdomain";
import { Card } from "./card";
import { Food99Panel } from "./food99-panel";
import { IfoodPanel } from "./ifood-panel";
import { IntegrationsForm } from "./integrations-form";
import { WhatsAppPanel } from "./whatsapp-panel";
import { getAccount } from "@/lib/whatsapp/account";
import { esSimulated, waOn } from "@/lib/whatsapp/graph";
import { testEnv } from "@/lib/whatsapp/test-mode";
import { fill, listTemplates, NOTICES, refreshTemplates } from "@/lib/whatsapp/templates";

export const metadata: Metadata = { title: "Integrações" };

const BLOCKS = [
  { id: "apps", label: "Apps de delivery" },
  { id: "whatsapp", label: "WhatsApp" },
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

async function Food99() {
  await connection();
  const store = await getCurrentStore();
  const [link, errors, job, flags] = await Promise.all([getLink("99food", store.slug), eventErrors("99food", store.slug), ensureOdJob("99food"), getFlags(store.slug)]);
  return <Food99Panel credentials={odOn("99food")} shopId={store.slug} link={link} errors={errors} job={job} steps={flags.food99Steps ?? {}} />;
}

async function WhatsApp() {
  await connection();
  const store = await getCurrentStore();
  const on = waOn();
  const account = on ? await getAccount(store.slug) : null;
  let templates = account ? await listTemplates(store.slug) : [];
  // enquanto houver modelo em análise, abrir a tela já confere na Meta
  if (templates.some((t) => t.status !== "APPROVED") && account?.status !== "desconectado") {
    await refreshTemplates(store.slug).catch((e) => console.error("[whatsapp] modelos", e));
    templates = await listTemplates(store.slug);
  }
  const notices = NOTICES.map((n) => {
    const t = templates.find((x) => x.name === n.name);
    return {
      kind: n.kind, label: n.label, example: fill(n.body, ["Maria", "A-1234", store.name]), status: t?.status ?? null, reason: t?.reason ?? null,
      marketing: t?.category === "MARKETING", on: account?.notices[n.kind] ?? true,
    };
  });
  return <WhatsAppPanel enabled={on} simulate={esSimulated()} testAvailable={!!testEnv()} appId={process.env.META_APP_ID ?? ""} configId={process.env.WHATSAPP_ES_CONFIG_ID ?? ""} account={account} notices={notices} />;
}

/** Espera no máximo `ms`; se falhar ou demorar, segue com o valor reserva e registra no log. */
function safe<T>(label: string, p: Promise<T>, fallback: T, ms = 6000): Promise<T> {
  return Promise.race([
    p.catch((e) => {
      console.error(`[integracoes] ${label}`, e instanceof Error ? e.message : e);
      return fallback;
    }),
    new Promise<T>((r) => setTimeout(() => {
      console.error(`[integracoes] ${label}: passou de ${ms} ms`);
      r(fallback);
    }, ms)),
  ]);
}

async function Marketing() {
  await connection();
  const store = await getCurrentStore();
  const [flags, sources, menu, h] = await Promise.all([
    getFlags(store.slug),
    safe("origens", ordersBySource(store.slug, 30), [] as Awaited<ReturnType<typeof ordersBySource>>),
    safe("cardápio", getMenu(store.slug), { products: [] } as unknown as Awaited<ReturnType<typeof getMenu>>),
    headers(),
  ]);
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const city = flags.address?.city ?? store.city;
  const sub = subdomainOf(store.slug, flags);
  const [meta, tiktok, rows, retry, place] = await Promise.all([
    safe("token meta", getSecret(store.slug, TOKEN_KEY.meta).then(Boolean), false),
    safe("token tiktok", getSecret(store.slug, TOKEN_KEY.tiktok).then(Boolean), false),
    safe("conversões", recentConversions(store.slug), [] as Awaited<ReturnType<typeof recentConversions>>),
    safe("reenvio automático", ensureRetryJob(), { on: false, why: "não respondeu a tempo; tente recarregar" }),
    safe("cofre", secretsPlace(), "tabela" as Awaited<ReturnType<typeof secretsPlace>>),
  ]);
  return (
    <IntegrationsForm
      conversions={{ meta, tiktok, rows, retry, place }}
      initial={marketingOf(flags)}
      menuUrl={menuUrl(store.slug, sub, origin)}
      bioUrl={bioUrl(store.slug, sub, origin)}
      feedUrl={`${storeBase(sub, origin)}/feed/${store.slug}/catalogo.xml`}
      feedReady={menu.products.some((p) => p.imageUrl)}
      sources={sources}
      storeName={store.name}
      autoTitle={autoTitle(store.name, city)}
      autoDescription={autoDescription(store.name, city, flags.address, onlinePayOn(store), diningOf(flags))}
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
        <Suspense fallback={<p className="muted">Carregando a 99Food…</p>}>
          <Food99 />
        </Suspense>
        <div className="fin-grid">
          <Card title="Keeta" brands={["keeta"]} state="breve">
            <p className="muted">Os pedidos da Keeta vão entrar no mesmo quadro de pedidos da loja.</p>
          </Card>
        </div>
      </section>

      <section className="panel settings-section int-anchor" id="whatsapp" aria-labelledby="whatsapp-t">
        <h2 id="whatsapp-t">WhatsApp</h2>
        <Suspense fallback={<p className="muted">Carregando o WhatsApp…</p>}>
          <WhatsApp />
        </Suspense>
      </section>

      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Marketing />
      </Suspense>
    </main>
  );
}
