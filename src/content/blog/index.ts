// Lista dos artigos do blog. Para publicar outro: criar o arquivo nesta pasta e incluir aqui.
// O sitemap, o llms.txt, a página /blog e as capas leem esta lista.

import { cardapioSemComissao } from "./cardapio-sem-comissao";
import { cmvPizzaria } from "./cmv-pizzaria";
import { sistemaPizzaria } from "./sistema-pizzaria";
import { taxaEntrega } from "./taxa-entrega";
import type { Post } from "./types";
import { whatsappApi } from "./whatsapp-api";

export const POSTS: Post[] = [cardapioSemComissao, sistemaPizzaria, whatsappApi, taxaEntrega, cmvPizzaria];

export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);

/** Data do conteúdo mais recente do blog. */
export const blogUpdated = () => POSTS.map((p) => p.updated).sort().at(-1)!;

/** "2027-01-01" vira "1 de janeiro de 2027", sem depender do fuso do servidor. */
export const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
