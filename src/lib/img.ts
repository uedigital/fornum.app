// Fotos no tamanho em que aparecem, sem o otimizador da Vercel (o plano tem cota mensal).
// Enviadas pelo painel: /api/foto/<id>?w=<largura> reduz no servidor e a CDN guarda.
// Fixas em public/fotos: as versões menores são geradas por scripts/fotos.mjs.

export const PHOTO_WIDTHS = [160, 200, 240, 300, 480, 600, 800, 1200];

function sized(url: string, w: number): string | null {
  if (url.startsWith("/api/foto/")) return `${url}?w=${w}`;
  const fixa = /^(\/fotos\/[a-z0-9-]+)\/([a-z0-9-]+)\.webp$/.exec(url);
  return fixa ? `${fixa[1]}/w/${fixa[2]}-${w}.webp` : null;
}

/** src e srcSet para um <img>. `original` é a largura do arquivo cheio, quando ele também é candidato. Endereço de fora fica como está. */
export function photo(url: string, widths: number[], sizes: string, original?: number) {
  if (!sized(url, widths[0])) return { src: url };
  const set = widths.map((w) => `${sized(url, w)} ${w}w`);
  if (original) set.push(`${url} ${original}w`);
  // sizes e srcSet antes de src: o Safari começa a baixar na ordem dos atributos
  return { sizes, srcSet: set.join(", "), src: sized(url, widths[widths.length - 1])! };
}

export const thumbPhoto = (url: string) => photo(url, [200, 300], "96px");
export const logoPhoto = (url: string) => photo(url, [160, 240], "72px");
export const coverPhoto = (url: string) => photo(url, [480, 800, 1200], "(min-width: 480px) 480px, 100vw", 1600);
export const sheetPhoto = (url: string) => photo(url, [480, 600], "(min-width: 480px) 480px, 100vw", 900);
