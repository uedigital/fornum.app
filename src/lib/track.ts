"use client";

// Origem do cliente (UTM) e eventos de conversão para Meta, TikTok e Google (GTM).
// Os scripts só existem na página quando a loja cadastrou o código na aba Integrações.

export interface Utm {
  source: string;
  medium: string;
  campaign?: string;
  content?: string;
  term?: string;
  /** clique de anúncio: gclid (Google), fbclid (Meta), ttclid (TikTok) */
  click?: "gclid" | "fbclid" | "ttclid";
  at: number;
}

const KEY = (slug: string) => `fornum:utm:${slug}`;

// ---------- aceite de cookies (aviso no início do cardápio) ----------

export type Consent = "aceito" | "rejeitado" | null;
const CKEY = (slug: string) => `fornum:cookies:${slug}`;
const EVT = "fornum:cookies";

export function getConsent(slug: string): Consent {
  try {
    const v = JSON.parse(localStorage.getItem(CKEY(slug)) ?? "null") as { v: Consent; at: number } | null;
    // a escolha vale por 6 meses; depois o aviso aparece de novo
    return v && Date.now() - v.at < 180 * 24 * 3600 * 1000 ? v.v : null;
  } catch {
    return null;
  }
}

export function setConsent(slug: string, v: "aceito" | "rejeitado" | null) {
  try {
    if (v === null) localStorage.removeItem(CKEY(slug));
    else localStorage.setItem(CKEY(slug), JSON.stringify({ v, at: Date.now() }));
    if (v === "rejeitado") localStorage.removeItem(`fornum:clid:${slug}`);
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
  window.dispatchEvent(new Event(EVT));
}

export function onConsent(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
}
const DAYS_30 = 30 * 24 * 3600 * 1000;
const clip = (v: string | null) => (v ? v.trim().slice(0, 80) : undefined);

/** Lê a origem da visita (último clique vale): UTM, clique de anúncio ou site que mandou o cliente. Guarda por 30 dias. */
export function captureUtm(slug: string) {
  try {
    const q = new URLSearchParams(window.location.search);
    const click = (["gclid", "fbclid", "ttclid"] as const).find((k) => q.get(k));
    const auto: Record<string, [string, string]> = { gclid: ["google", "cpc"], fbclid: ["meta", "paid_social"], ttclid: ["tiktok", "paid_social"] };
    let u: Utm | null = null;
    if (q.get("utm_source")) {
      u = { source: clip(q.get("utm_source"))!, medium: clip(q.get("utm_medium")) ?? "(nao_informado)", campaign: clip(q.get("utm_campaign")), content: clip(q.get("utm_content")), term: clip(q.get("utm_term")), click, at: Date.now() };
    } else if (click) {
      u = { source: auto[click][0], medium: auto[click][1], click, at: Date.now() };
    } else if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host && !host.endsWith(window.location.hostname.split(".").slice(-3).join("."))) {
        const social = /(instagram|facebook|tiktok|whatsapp|wa\.me|t\.co|twitter|x\.com)/.test(host);
        const search = /(google|bing|yahoo|duckduckgo)/.test(host);
        u = { source: host.split(".").slice(-2, -1)[0] ?? host, medium: search ? "organic" : social ? "social" : "referral", at: Date.now() };
      }
    }
    if (u) localStorage.setItem(KEY(slug), JSON.stringify(u));
    // identificadores de clique, para a API de Conversões ligar a compra ao anúncio
    const ids = { ...readClicks(slug) };
    if (q.get("fbclid")) ids.fbclid = { v: q.get("fbclid")!.slice(0, 500), at: Date.now() };
    if (q.get("ttclid")) ids.ttclid = { v: q.get("ttclid")!.slice(0, 500), at: Date.now() };
    if ((q.get("fbclid") || q.get("ttclid")) && getConsent(slug) === "aceito") localStorage.setItem(`fornum:clid:${slug}`, JSON.stringify(ids));
  } catch {
    /* navegador sem armazenamento: segue sem origem */
  }
}

export function readUtm(slug: string): Utm | null {
  try {
    const u = JSON.parse(localStorage.getItem(KEY(slug)) ?? "null") as Utm | null;
    return u && Date.now() - u.at < DAYS_30 ? u : null;
  } catch {
    return null;
  }
}

type Clicks = { fbclid?: { v: string; at: number }; ttclid?: { v: string; at: number } };
function readClicks(slug: string): Clicks {
  try {
    const c = JSON.parse(localStorage.getItem(`fornum:clid:${slug}`) ?? "{}") as Clicks;
    for (const k of ["fbclid", "ttclid"] as const) if (c[k] && Date.now() - c[k]!.at > DAYS_30) delete c[k];
    return c;
  } catch {
    return {};
  }
}

const cookie = (n: string) => {
  const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`));
  return m ? decodeURIComponent(m[1]).slice(0, 500) : undefined;
};

export interface AdIds { fbp?: string; fbc?: string; ttp?: string; ttclid?: string; url?: string; consent?: boolean }

/** Cookies e cliques dos anúncios (Meta e TikTok) para o pedido levar ao servidor. */
export function readAdIds(slug: string): AdIds {
  if (getConsent(slug) !== "aceito") return { consent: false, url: typeof window === "undefined" ? undefined : window.location.href.slice(0, 500) };
  try {
    const c = readClicks(slug);
    return {
      fbp: cookie("_fbp"),
      fbc: cookie("_fbc") ?? (c.fbclid ? `fb.1.${c.fbclid.at}.${c.fbclid.v}` : undefined),
      ttp: cookie("_ttp"),
      ttclid: c.ttclid?.v,
      url: window.location.href.slice(0, 500),
      consent: true,
    };
  } catch {
    return {};
  }
}

type W = typeof window & { fbq?: (...a: unknown[]) => void; ttq?: { track: (e: string, d?: object, o?: object) => void }; dataLayer?: object[] };

export interface TrackItem { id: string; name: string; priceCents: number; qty?: number }

/** Um evento, nos três lugares de uma vez. Sem os scripts na página, não faz nada. */
export function track(event: "view_item" | "add_to_cart" | "begin_checkout" | "purchase", d: { valueCents: number; items?: TrackItem[]; orderId?: string }) {
  if (typeof window === "undefined") return;
  const w = window as W;
  const value = Math.round(d.valueCents) / 100;
  const items = d.items ?? [];
  const meta = { view_item: "ViewContent", add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", purchase: "Purchase" }[event];
  const tiktok = { view_item: "ViewContent", add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", purchase: "Purchase" }[event];
  const ids = items.map((i) => i.id);
  try {
    w.fbq?.("track", meta, { value, currency: "BRL", content_ids: ids, content_type: "product", contents: items.map((i) => ({ id: i.id, quantity: i.qty ?? 1 })), num_items: items.reduce((t, i) => t + (i.qty ?? 1), 0) || undefined }, d.orderId ? { eventID: d.orderId } : undefined);
  } catch { /* script do Meta com problema: não trava o pedido */ }
  try {
    w.ttq?.track(tiktok, { value, currency: "BRL", content_type: "product", contents: items.map((i) => ({ content_id: i.id, content_name: i.name, quantity: i.qty ?? 1, price: i.priceCents / 100 })) }, d.orderId ? { event_id: d.orderId } : undefined);
  } catch { /* idem TikTok */ }
  if (w.dataLayer) {
    w.dataLayer.push({ ecommerce: null });
    w.dataLayer.push({ event, ecommerce: { currency: "BRL", value, transaction_id: d.orderId, items: items.map((i) => ({ item_id: i.id, item_name: i.name, price: i.priceCents / 100, quantity: i.qty ?? 1 })) } });
  }
}

/** Contato enviado na página de vendas. Só sai com o aceite de cookies (sem os scripts, não faz nada). */
export function trackLead(slug: string) {
  if (getConsent(slug) !== "aceito") return;
  const w = window as W;
  try { w.fbq?.("track", "Lead"); } catch { /* script com problema: não trava o envio */ }
  try { w.ttq?.track("SubmitForm"); } catch { /* idem */ }
  w.dataLayer?.push({ event: "generate_lead" });
}
