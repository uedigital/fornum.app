"use client";

import Script from "next/script";
import { TURNSTILE_SITE_KEY } from "@/lib/turnstile";

/**
 * Caixa "não sou robô" da Cloudflare. Dentro de um <form>, ela mesma cria o
 * campo cf-turnstile-response que o servidor confere. Sem chave, não aparece.
 */
export function Turnstile() {
  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      <div className="cf-turnstile" data-sitekey={TURNSTILE_SITE_KEY} data-language="pt-br" data-theme="light" data-size="flexible" />
    </>
  );
}
