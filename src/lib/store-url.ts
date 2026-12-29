// Endereço público da loja: subdomínio (minha-loja.fornum.com.br) quando o domínio está ligado, senão o endereço atual.

export function storeBase(slug: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${slug}.${d}` : origin;
}

/** Cardápio público: na raiz do subdomínio, ou /c/loja sem domínio. */
export function menuUrl(slug: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${slug}.${d}/` : `${origin}/c/${slug}`;
}

export function bioUrl(slug: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${slug}.${d}/bio` : `${origin}/b/${slug}`;
}
