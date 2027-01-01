// Link curto de cada produto, para promoção no WhatsApp: minha-loja.fornum.com.br/calabresa
// Sem acesso ao banco: o mesmo cálculo roda no servidor (ao salvar) e no painel (prévia).

import type { Product } from "@/lib/types";

/** Caminhos que já são do Fornum e não podem virar link de produto. */
export const RESERVED = new Set(["loja", "cozinha", "cardapio", "entrar", "convite", "termos", "privacidade", "auth", "api", "bio", "c", "l", "b", "m", "s", "www", "admin", "fornum"]);

const STOP = new Set(["e", "de", "da", "do", "das", "dos", "com", "a", "o", "ao", "na", "no", "em", "para"]);

/** "Pizza de Costela Desfiada" vira "costela-desfiada"; "Diávola (Pepperoni e Azeitonas)" vira "diavola". */
export function slugify(name: string, max = 24): string {
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words[0] === "pizza" && words.length > 1) {
    words.shift();
    while (words.length > 1 && STOP.has(words[0])) words.shift();
  }
  const out: string[] = [];
  for (const w of words) {
    if ([...out, w].join("-").length > max) break;
    out.push(w);
  }
  if (!out.length && words[0]) out.push(words[0].slice(0, max));
  while (out.length > 1 && STOP.has(out[out.length - 1])) out.pop();
  return out.join("-") || "produto";
}

export const validCode = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(v) && !RESERVED.has(v);

/** Código de cada produto: mantém o que já foi gravado (o link não quebra se o nome mudar) e cria para os novos. */
export function linkCodes(products: Pick<Product, "id" | "name" | "link">[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const p of products) {
    if (validCode(p.link) && !used.has(p.link)) { out.set(p.id, p.link); used.add(p.link); }
  }
  for (const p of products) {
    if (out.has(p.id)) continue;
    const base = slugify(p.name);
    let code = base;
    for (let n = 2; used.has(code) || RESERVED.has(code); n++) code = `${base}-${n}`;
    out.set(p.id, code);
    used.add(code);
  }
  return out;
}

/** Grava o código em cada produto. Devolve true se mudou algo. */
export function ensureLinks(products: Product[]): boolean {
  const codes = linkCodes(products);
  let changed = false;
  for (const p of products) {
    const c = codes.get(p.id)!;
    if (p.link !== c) { p.link = c; changed = true; }
  }
  return changed;
}

/** Endereço público do link. Com o domínio ligado: subdomínio da loja; sem ele: /l/loja/codigo no endereço atual. */
export function productUrl(storeSlug: string, sub: string, code: string, domain: string | undefined, origin: string): string {
  return domain ? `https://${sub}.${domain}/${code}` : `${origin}/l/${storeSlug}/${code}`;
}
