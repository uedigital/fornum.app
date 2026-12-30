// Importação da base de clientes da loja. Só no servidor. O arquivo não é guardado.
// Importado entra sem aceite de promoção; cadastro existente só ganha nome (se não tinha) e o histórico de antes.

import type { ImportRow, ParsedCsv } from "@/lib/customer-csv";
import { TAG_CHATTED, TAG_ORDERED } from "@/lib/customer-tags";
import { ready } from "@/lib/db";
import { customerPhone } from "@/lib/whatsapp/phone";
import { fmtPhone } from "./orders";

/** Quem entra: só quem já fez pedido (padrão) ou todos os contatos. Vale para a planilha do Brendi. */
export type Who = "pedidos" | "todos";

export interface ImportSummary {
  format: ParsedCsv["format"];
  who: Who;
  total: number;
  created: number;
  /** já cadastrados que ganham nome ou histórico */
  updated: number;
  /** já cadastrados em que nada muda */
  unchanged: number;
  repeated: number;
  invalid: number;
  noName: number;
  /** válidos que já fizeram pedido e que nunca pediram (só no Brendi) */
  ordered: number;
  chatted: number;
}
export interface ImportResult {
  summary: ImportSummary;
  /** os totais de cada escolha, para a prévia */
  options: Record<Who, ImportSummary>;
  invalid: ParsedCsv["invalid"];
  sample: { name: string; phone: string; orders: number | null; lastOrder: string | null; isNew: boolean }[];
}

interface Existing {
  phone: string; first_name: string; last_name: string; tags: string[];
  ext_source: string | null; ext_orders: number | null; ext_last_order: string | null; ext_segment: string | null; ext_products: string | null;
}
type Source = "brendi" | "planilha";

const tagOf = (r: ImportRow) => (r.orders ? TAG_ORDERED : TAG_CHATTED);

/** O que muda em quem já existe. Precisa dizer o mesmo que o "on conflict" lá embaixo. */
function changes(e: Existing, r: ImportRow, source: Source): boolean {
  if (!e.first_name && !e.last_name && r.firstName) return true;
  if (source === "planilha") return false;
  const tag = tagOf(r);
  return (
    !e.tags.includes(tag) ||
    e.tags.includes(tag === TAG_ORDERED ? TAG_CHATTED : TAG_ORDERED) ||
    e.ext_source !== "brendi" ||
    (r.orders ?? e.ext_orders) !== e.ext_orders ||
    (r.lastOrder ?? e.ext_last_order) !== e.ext_last_order ||
    (r.segment ?? e.ext_segment) !== e.ext_segment ||
    (r.products ?? e.ext_products) !== e.ext_products
  );
}

function plan(file: ParsedCsv, who: Who, known: Map<string, Existing>, source: Source) {
  const brendi = source === "brendi";
  const chosen = brendi && who === "pedidos" ? file.rows.filter((r) => r.orders) : file.rows;
  let created = 0, updated = 0, unchanged = 0;
  const write: Record<string, string | number | null>[] = [];
  for (const row of chosen) {
    // quem nunca pediu entra só como contato, sem histórico (o Brendi às vezes manda data ou produto com 0 pedidos)
    const r = brendi && !row.orders ? { ...row, orders: 0, lastOrder: null, segment: null, products: null } : row;
    const e = known.get(r.phone);
    if (!e) created++;
    else if (changes(e, r, source)) updated++;
    else {
      unchanged++;
      continue;
    }
    write.push({ phone: e?.phone ?? r.phone, first_name: r.firstName, last_name: r.lastName, tag: brendi ? tagOf(r) : null, orders: r.orders, last_order: r.lastOrder, segment: r.segment, products: r.products });
  }
  const ordered = brendi ? file.rows.filter((r) => r.orders).length : 0;
  const summary: ImportSummary = {
    format: file.format, who: brendi ? who : "todos", total: file.total, created, updated, unchanged,
    repeated: file.repeated, invalid: file.invalid.length, noName: chosen.filter((r) => !r.firstName).length,
    ordered, chatted: brendi ? file.rows.length - ordered : 0,
  };
  return { chosen, write, summary };
}

/** Sem "by", só monta a prévia. Com "by", grava e registra quem importou. */
export async function importCustomers(store: string, file: ParsedCsv, who: Who, by?: { email: string | null }): Promise<ImportResult | null> {
  const db = await ready();
  if (!db) return null;
  return db.begin(async (tx) => {
    // duas importações da mesma loja ao mesmo tempo entram em fila
    if (by) await tx`select pg_advisory_xact_lock(724002, hashtext(${store}))`;
    const current = await tx<Existing[]>`
      select phone, first_name, last_name, tags, ext_source, ext_orders, to_char(ext_last_order, 'YYYY-MM-DD') as ext_last_order, ext_segment, ext_products
      from customers where store_slug = ${store} order by updated_at`;
    // cadastro antigo pode estar sem o nono dígito: compara no mesmo formato
    const known = new Map(current.map((c) => [customerPhone(c.phone) ?? c.phone, c]));
    const source: Source = file.format === "brendi" ? "brendi" : "planilha";
    const plans = { pedidos: plan(file, "pedidos", known, source), todos: plan(file, "todos", known, source) };
    const { chosen, write, summary } = plans[who];

    if (by) {
      const brendi = source === "brendi";
      for (let i = 0; i < write.length; i += 1000) {
        await tx`
          insert into customers (store_slug, phone, first_name, last_name, email, source, ext_source, ext_orders, ext_last_order, ext_segment, ext_products, tags)
          select ${store}, x.phone, x.first_name, x.last_name, '', ${source}, ${brendi ? source : null}, x.orders, x.last_order, x.segment, x.products,
                 case when x.tag is null then '{}'::text[] else array[x.tag] end
          from jsonb_to_recordset(${tx.json(write.slice(i, i + 1000))}::jsonb)
            as x(phone text, first_name text, last_name text, orders int, last_order date, segment text, products text, tag text)
          on conflict (store_slug, phone) do update set
            first_name = case when customers.first_name = '' and customers.last_name = '' then excluded.first_name else customers.first_name end,
            last_name = case when customers.first_name = '' and customers.last_name = '' then excluded.last_name else customers.last_name end,
            ext_source = coalesce(excluded.ext_source, customers.ext_source),
            ext_orders = coalesce(excluded.ext_orders, customers.ext_orders),
            ext_last_order = coalesce(excluded.ext_last_order, customers.ext_last_order),
            ext_segment = coalesce(excluded.ext_segment, customers.ext_segment),
            ext_products = coalesce(excluded.ext_products, customers.ext_products),
            -- as duas etiquetas automáticas se excluem; as manuais ficam
            tags = case when excluded.tags = '{}' then customers.tags
                        else array_remove(array_remove(customers.tags, ${TAG_ORDERED}), ${TAG_CHATTED}) || excluded.tags end`;
      }
      await tx`
        insert into customer_imports (store_slug, created_by, format, totals)
        values (${store}, ${by.email}, ${file.format}, ${tx.json({ ...summary })})`;
    }

    return {
      summary,
      options: { pedidos: plans.pedidos.summary, todos: plans.todos.summary },
      invalid: file.invalid,
      sample: chosen.slice(0, 5).map((r) => ({
        name: `${r.firstName} ${r.lastName}`.trim(), phone: fmtPhone(r.phone), orders: r.orders,
        lastOrder: r.lastOrder?.split("-").reverse().join("/") ?? null, isNew: !known.has(r.phone),
      })),
    };
  });
}
