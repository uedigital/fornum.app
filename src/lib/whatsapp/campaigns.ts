// Campanhas de marketing: modelo aprovado pela Meta e só para quem aceitou promoções. Só no servidor.

import { ready } from "@/lib/db";
import { ensureRetryJob, soon } from "./outbox";
import { waNumber } from "./phone";
import { createTemplate } from "./templates";
import type { CampaignRow } from "./types";

export type Audience = "todos" | "sem_pedir" | "pediram" | "etiqueta";
const audienceLabel = (a: string, days: number | null, tag: string | null) =>
  a === "etiqueta" ? `Etiqueta “${tag}” (quem aceita promoções)` : a === "sem_pedir" ? `Sem pedir há ${days} dias ou mais` : a === "pediram" ? `Pediram nos últimos ${days} dias` : "Todos que aceitam promoções";

/** Só quem aceitou promoções, não pediu para sair e tem telefone válido. */
export async function audience(store: string, filter: Audience, days: number, tag = "") {
  const sql = (await ready())!;
  const paid = sql`o.customer_id = c.id and o.payment_status in ('aprovado', 'na_entrega') and o.status <> 'cancelado'`;
  const rows = [...(await sql<{ id: string; phone: string; first_name: string }[]>`
    select c.id, c.phone, c.first_name from customers c
    where c.store_slug = ${store} and c.marketing_opt_in
      and not exists (select 1 from wa_contacts w where w.store_slug = c.store_slug and w.opted_out_at is not null and w.phone_key = left(c.phone, 2) || right(c.phone, 8))
      ${filter === "sem_pedir" ? sql`and not exists (select 1 from orders o where ${paid} and o.created_at > now() - make_interval(days => ${days}))` : sql``}
      ${filter === "pediram" ? sql`and exists (select 1 from orders o where ${paid} and o.created_at > now() - make_interval(days => ${days}))` : sql``}
      ${filter === "etiqueta" ? sql`and ${tag} = any(c.tags)` : sql``}
    order by c.id`)];
  return rows.flatMap((r) => {
    const phone = waNumber(r.phone);
    return phone ? [{ id: r.id, phone, name: r.first_name.trim().split(/\s+/)[0] || "cliente" }] : [];
  });
}

const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);

export async function createMarketingTemplate(store: string, input: { name: string; body: string; buttonText: string }, menu: string): Promise<string | null> {
  const sql = (await ready())!;
  const name = slug(input.name);
  const body = input.body.trim();
  const button = input.buttonText.trim();
  if (!name) return "Dê um nome ao modelo.";
  if (name.startsWith("fornum_")) return "Esse nome é reservado. Use outro.";
  if (body.length < 10 || body.length > 900) return "O texto precisa ter de 10 a 900 caracteres.";
  const vars = body.match(/\{\{[^}]*\}\}/g) ?? [];
  if (vars.some((v) => v !== "{{1}}") || vars.length > 1) return "Use só {{1}}, uma vez, para o nome do cliente.";
  if (/^\{\{1\}\}|\{\{1\}\}[.!?]?$/.test(body)) return "A Meta não aceita texto que começa ou termina em {{1}}. Escreva algo antes e depois, como “Olá, {{1}}! …”.";
  if (button.length > 25) return "O texto do botão vai até 25 caracteres.";
  const [dup] = await sql`select 1 from wa_templates where store_slug = ${store} and name = ${name}`;
  if (dup) return "Já existe um modelo com esse nome.";
  const url = button ? `${menu}${menu.includes("?") ? "&" : "?"}utm_source=whatsapp&utm_medium=campanha&utm_campaign=${name}` : null;
  await createTemplate(store, { name, kind: "marketing", label: input.name.trim().slice(0, 60), category: "MARKETING", body, examples: vars.length ? ["Maria"] : [], buttonText: button || null, buttonUrl: url });
  return null;
}

export async function createCampaign(store: string, input: { name: string; template: string; audience: Audience; days: number; tag?: string; at: string | null }, by: string | null): Promise<string | null> {
  const sql = (await ready())!;
  const [t] = await sql<{ body: string }[]>`select body from wa_templates where store_slug = ${store} and name = ${input.template} and kind = 'marketing' and status = 'APPROVED'`;
  if (!t) return "Escolha um modelo aprovado pela Meta.";
  const at = input.at ? new Date(input.at) : new Date();
  if (Number.isNaN(at.getTime())) return "Data inválida.";
  if (input.at && (at.getTime() < Date.now() || at.getTime() > Date.now() + 60 * 86_400_000)) return "Agende para uma data futura, em até 60 dias.";
  const list = await audience(store, input.audience, input.days, input.tag);
  if (!list.length) return "Ninguém nesse público aceita promoções.";
  await sql.begin(async (tx) => {
    const [c] = await tx<{ id: string }[]>`
      insert into wa_campaigns (store_slug, name, template_name, audience, days, tag, total, scheduled_at, created_by)
      values (${store}, ${input.name.trim().slice(0, 60) || input.template}, ${input.template}, ${input.audience}, ${input.audience === "sem_pedir" || input.audience === "pediram" ? input.days : null}, ${input.audience === "etiqueta" ? input.tag ?? "" : null}, ${list.length}, ${at}, ${by})
      returning id`;
    for (const p of list) {
      await tx`
        insert into wa_outbox (store_slug, kind, dedupe, phone, template_name, params, campaign_id, customer_id, next_try_at)
        values (${store}, 'campanha', ${`c${c.id}:${p.phone}`}, ${p.phone}, ${input.template}, ${tx.json(t.body.includes("{{1}}") ? [p.name] : [])}, ${c.id}, ${p.id}, ${at})
        on conflict (store_slug, dedupe) do nothing`;
    }
  });
  await ensureRetryJob();
  if (!input.at) soon();
  return null;
}

export async function cancelCampaign(store: string, id: number) {
  const sql = (await ready())!;
  const r = await sql`update wa_campaigns set canceled_at = now() where id = ${id} and store_slug = ${store} and canceled_at is null`;
  if (r.count) await sql`update wa_outbox set status = 'cancelado', last_error = 'Campanha cancelada' where campaign_id = ${id} and status = 'pendente'`;
}

export async function listCampaigns(store: string): Promise<CampaignRow[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = [...(await sql<{ id: string; name: string; template_name: string; audience: string; days: number | null; tag: string | null; total: number; scheduled_at: Date; canceled_at: Date | null; future: boolean; pending: number; sent: number; delivered: number; read: number; errors: number; skipped: number }[]>`
    select c.*, c.scheduled_at > now() as future,
      count(*) filter (where o.status = 'pendente')::int as pending,
      count(*) filter (where o.status = 'enviado' and coalesce(m.status, '') <> 'failed')::int as sent,
      count(*) filter (where m.status in ('delivered', 'read'))::int as delivered,
      count(*) filter (where m.status = 'read')::int as read,
      count(*) filter (where o.status = 'erro' or m.status = 'failed')::int as errors,
      count(*) filter (where o.status = 'cancelado')::int as skipped
    from wa_campaigns c
    left join wa_outbox o on o.campaign_id = c.id
    left join wa_messages m on m.wamid = o.wamid
    where c.store_slug = ${store}
    group by c.id order by c.created_at desc limit 30`)];
  return rows.map((r) => ({
    id: Number(r.id), name: r.name, template: r.template_name, audience: audienceLabel(r.audience, r.days, r.tag), at: r.scheduled_at.toISOString(),
    status: r.canceled_at ? "cancelada" : r.future ? "agendada" : r.pending ? "enviando" : "enviada",
    total: r.total, pending: r.pending, sent: r.sent, delivered: r.delivered, read: r.read, errors: r.errors, skipped: r.skipped,
  }));
}
