// Endereço público da loja: subdomínio (minha-loja.fornum.com.br) quando o domínio está ligado, senão o endereço atual.
// `sub` é o subdomínio público (publicSub / subdomainOf); o slug só entra no caminho sem domínio.

export function storeBase(sub: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${sub}.${d}` : origin;
}

/** Cardápio público: na raiz do subdomínio, ou /c/loja sem domínio. */
export function menuUrl(slug: string, sub: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${sub}.${d}/` : `${origin}/c/${slug}`;
}

export function bioUrl(slug: string, sub: string, origin: string): string {
  const d = process.env.FORNUM_DOMAIN ?? process.env.NEXT_PUBLIC_FORNUM_DOMAIN;
  return d ? `https://${sub}.${d}/bio` : `${origin}/b/${slug}`;
}
