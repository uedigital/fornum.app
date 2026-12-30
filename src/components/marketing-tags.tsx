"use client";

import Script from "next/script";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { captureUtm, getConsent, onConsent, setConsent } from "@/lib/track";

/**
 * Pixels e Tag Manager da loja, só nas páginas do cliente (cardápio, pagamento, pedido, bio).
 * Os códigos vêm da aba Integrações; vazio = o script nem é carregado.
 * Também guarda de onde o cliente veio (UTM), para o pedido sair com a origem.
 */
export function MarketingTags({ slug, storeName, metaPixelId, tiktokPixelId, gtmId, bannerText }: { slug: string; storeName: string; metaPixelId: string; tiktokPixelId: string; gtmId: string; bannerText?: string }) {
  // "pendente" no servidor e até ler o navegador: nada de pixel antes da escolha do cliente
  const consent = useSyncExternalStore(onConsent, () => getConsent(slug) ?? "pendente", () => "carregando");
  const ok = consent === "aceito";
  useEffect(() => captureUtm(slug), [slug, consent]);
  return (
    <>
      {consent === "pendente" && <CookieBanner slug={slug} storeName={storeName} text={bannerText} />}
      {ok && <Tags metaPixelId={metaPixelId} tiktokPixelId={tiktokPixelId} gtmId={gtmId} />}
    </>
  );
}

/** Aviso de cookies no início do cardápio: o cliente aceita ou rejeita antes de seguir. */
function CookieBanner({ slug, storeName, text }: { slug: string; storeName: string; text?: string }) {
  return (
    <div className="cx-cookies" role="dialog" aria-modal="true" aria-labelledby="cx-cookies-t" aria-describedby="cx-cookies-d">
      <div className="cx-cookies-box">
        <h2 id="cx-cookies-t">Cookies</h2>
        <p id="cx-cookies-d">
          {text ?? `A ${storeName} usa cookies para lembrar de você, mostrar ofertas que combinam com o que você gosta e saber quais anúncios funcionam. Você pode mudar a escolha depois em Cookies, no fim do cardápio.`}{" "}
          <Link href="/privacidade" target="_blank">Política de privacidade</Link>.
        </p>
        <div className="cx-cookies-actions">
          <button type="button" className="cx-cta" onClick={() => setConsent(slug, "aceito")}>Aceitar cookies</button>
          <button type="button" className="cx-cookies-reject" onClick={() => reject(slug)}>Rejeitar e reduzir a experiência</button>
        </div>
      </div>
    </div>
  );
}

function reject(slug: string) {
  const w = window as typeof window & { fbq?: unknown; ttq?: unknown; dataLayer?: unknown };
  const loaded = !!(w.fbq || w.ttq || w.dataLayer);
  setConsent(slug, "rejeitado");
  // se os pixels já estavam carregados (aceitou antes e mudou de ideia), recarrega para tirá-los da página
  if (loaded) window.location.reload();
}

/** Reabre o aviso de cookies (link no rodapé do cardápio). */
export function CookieSettingsLink({ slug }: { slug: string }) {
  return (
    <button type="button" className="cx-legal-btn" onClick={() => setConsent(slug, null)}>
      Cookies
    </button>
  );
}

function Tags({ metaPixelId, tiktokPixelId, gtmId }: { metaPixelId: string; tiktokPixelId: string; gtmId: string }) {
  return (
    <>
      {gtmId && (
        <>
          <Script id="fornum-gtm" strategy="afterInteractive">
            {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(gtmId)});`}
          </Script>
          <noscript>
            <iframe src={`https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(gtmId)}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} title="Google Tag Manager" />
          </noscript>
        </>
      )}
      {metaPixelId && (
        <Script id="fornum-meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(metaPixelId)});fbq('track','PageView');`}
        </Script>
      )}
      {tiktokPixelId && (
        <Script id="fornum-tiktok-pixel" strategy="afterInteractive">
          {`!function (w, d, t) {w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=d.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=d.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load(${JSON.stringify(tiktokPixelId)});ttq.page();}(window, document, 'ttq');`}
        </Script>
      )}
    </>
  );
}
