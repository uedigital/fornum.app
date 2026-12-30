// Sacola montada pelo atendente: fica no servidor com um id curto e vale 24 horas.
// Guarda só o que o cliente escolheu; o preço é sempre refeito com o cardápio atual.

import { randomBytes } from "node:crypto";
import { ready } from "@/lib/db";
import { loadMenu } from "@/lib/data/menu";
import { categoryShown } from "@/lib/hours";
import { priceLine, type MenuDoc, type MenuPick } from "@/lib/menu-price";
import { money } from "@/lib/money";

export interface ItemSacola {
  pick: MenuPick;
  qty: number;
  nome: string;
  unitCents: number;
}

/** Só o que o cliente vê agora no cardápio (categoria escondida ou fora do horário não entra). */
export async function cardapioVisivel(slug: string): Promise<MenuDoc> {
  // loadMenu (e não getMenu) para também funcionar dentro de after(), no webhook
  const menu = await loadMenu(slug);
  const categories = menu.categories.filter((c) => categoryShown(c));
  const ids = new Set(categories.map((c) => c.id));
  return { ...menu, categories, products: menu.products.filter((p) => ids.has(p.categoryId)) };
}

const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
const novoId = () => [...randomBytes(10)].map((b) => ALFABETO[b % ALFABETO.length]).join("");

export async function guardarSacola(slug: string, canal: string, conversaId: number | null, itens: ItemSacola[], modo: "delivery" | "retirada" | null, endereco: string | null): Promise<string> {
  const sql = (await ready())!;
  const id = novoId();
  await sql`
    insert into atendente_sacolas (id, store_slug, canal, conversa_id, itens, modo, endereco, expira_em)
    values (${id}, ${slug}, ${canal}, ${conversaId}, ${sql.json(itens as never)}, ${modo}, ${endereco}, now() + interval '24 hours')`;
  return id;
}

/** Sacola para o cardápio carregar. Null: não existe ou venceu. */
export async function abrirSacola(slug: string, id: string) {
  const sql = await ready();
  if (!sql || !/^[a-z0-9]{6,20}$/.test(id)) return null;
  const [row] = await sql<{ itens: ItemSacola[]; modo: "delivery" | "retirada" | null; endereco: string | null }[]>`
    select itens, modo, endereco from atendente_sacolas where id = ${id} and store_slug = ${slug} and expira_em > now()`;
  if (!row) return null;
  const menu = await cardapioVisivel(slug);
  const linhas: { name: string; detail?: string; qty: number; unitCents: number; pick: MenuPick }[] = [];
  const avisos: string[] = [];
  for (const item of row.itens) {
    const p = priceLine(menu, item.pick);
    if (typeof p === "string") {
      avisos.push(`${item.nome} não entrou na sacola. ${p}`);
      continue;
    }
    if (p.unitCents !== item.unitCents) avisos.push(`O preço de ${p.name} mudou para ${money(p.unitCents)}.`);
    linhas.push({ name: p.name, detail: p.detail, qty: item.qty, unitCents: p.unitCents, pick: item.pick });
  }
  return { linhas, avisos, modo: row.modo, endereco: row.endereco };
}
