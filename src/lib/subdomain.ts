// Endereço público da loja (o subdomínio). O slug interno (banco, fotos, rotas /c/loja) não muda.
// Vale o campo `subdomain` da loja; sem ele, o padrão abaixo; sem os dois, o próprio slug.

const PADRAO: Record<string, string> = { "hugos-pizza": "hugopizza" };
const VALIDO = /^[a-z0-9-]{2,40}$/;

export function subdomainOf(slug: string, flags?: { subdomain?: string }): string {
  const s = flags?.subdomain?.trim().toLowerCase();
  return s && VALIDO.test(s) && s !== "www" ? s : (PADRAO[slug] ?? slug);
}
