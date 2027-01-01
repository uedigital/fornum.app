// Endereços que o atendente manda ao cliente. Só no servidor.

import { menuUrl } from "@/lib/store-url";
import { productUrl } from "@/lib/short-link";

const dominio = () => process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;

/** Endereço do sistema para montar links quando não há domínio com subdomínio por loja. */
export function origemPadrao(): string {
  if (process.env.FORNUM_URL) return process.env.FORNUM_URL.replace(/\/$/, "");
  return process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
}

export function linksDaLoja(slug: string, sub: string, origem: string) {
  const d = dominio();
  const ok = !!(d || origem);
  return {
    cardapio: ok ? `${menuUrl(slug, sub, origem)}?utm_source=whatsapp&utm_medium=atendente&utm_campaign=cardapio` : null,
    produto: (codigo: string) => (ok ? `${productUrl(slug, sub, codigo, d, origem)}?utm_medium=atendente` : null),
    sacola: (id: string) => (d ? `https://${sub}.${d}/s/${id}` : origem ? `${origem}/s/${slug}/${id}` : null),
  };
}
