import type { ReactNode } from "react";

export interface Section { id: string; title: string; body: ReactNode }

/** Um artigo do blog. O modelo da página monta título, resposta rápida, índice, seções, perguntas, fontes e dados estruturados. */
export interface Post {
  slug: string;
  /** título da página (H1) */
  title: string;
  /** <title>, até uns 60 caracteres */
  seoTitle: string;
  /** description, até uns 155 caracteres */
  description: string;
  category: string;
  /** AAAA-MM-DD */
  published: string;
  /** AAAA-MM-DD: só muda quando o conteúdo muda */
  updated: string;
  minutes: number;
  /** resposta direta à pergunta do título, em 2 ou 3 frases que façam sentido sozinhas */
  answer: string;
  sections: Section[];
  faq: [string, string][];
  /** origem dos números citados */
  sources: { label: string; url: string }[];
  /** slugs de leituras ligadas */
  related: string[];
  /** chamada para assinar, no meio do texto */
  cta: { title: string; text: string };
}
