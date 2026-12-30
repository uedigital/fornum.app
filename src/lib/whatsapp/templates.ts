// Modelos de mensagem (templates): os avisos do pedido e os de marketing criados pela loja. Só no servidor.

import { ready } from "@/lib/db";
import { getSecret } from "@/lib/data/secrets";
import { graph, GraphError } from "./graph";

export const TOKEN_KEY = "whatsapp_token";

export type NoticeKind = "pedido_confirmado" | "pedido_saiu" | "pedido_pronto" | "pedido_cancelado";

/** {{1}} nome do cliente, {{2}} código do pedido, {{3}} nome da loja. A Meta recusa texto que começa ou termina em variável. */
export const NOTICES: { kind: NoticeKind; name: string; label: string; body: string }[] = [
  { kind: "pedido_confirmado", name: "fornum_pedido_confirmado", label: "Pedido confirmado", body: "Olá, {{1}}! Seu pedido {{2}} foi confirmado pela {{3}} e já vai para o preparo." },
  { kind: "pedido_saiu", name: "fornum_pedido_saiu", label: "Saiu para entrega", body: "Olá, {{1}}! Seu pedido {{2}} da {{3}} saiu para entrega." },
  { kind: "pedido_pronto", name: "fornum_pedido_pronto", label: "Pronto para retirada", body: "Olá, {{1}}! Seu pedido {{2}} já está pronto para retirada na {{3}}. Esperamos você." },
  { kind: "pedido_cancelado", name: "fornum_pedido_cancelado", label: "Pedido cancelado", body: "Olá, {{1}}. Seu pedido {{2}} da {{3}} foi cancelado. Se tiver dúvida, responda esta mensagem." },
];

export const fill = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (all, n) => params[Number(n) - 1] ?? all);

export const OPT_OUT_FOOTER = "Responda SAIR para não receber mais.";

export interface TemplateRow { name: string; kind: string; label: string; category: string; body: string; button_text: string | null; button_url: string | null; status: string; reason: string | null }

export async function listTemplates(store: string): Promise<TemplateRow[]> {
  const sql = await ready();
  if (!sql) return [];
  return [...(await sql<TemplateRow[]>`select name, kind, label, category, body, button_text, button_url, status, reason from wa_templates where store_slug = ${store} order by created_at, name`)];
}

async function account(store: string) {
  const sql = (await ready())!;
  const [a] = await sql<{ waba_id: string }[]>`select waba_id from wa_accounts where store_slug = ${store} and status <> 'desconectado'`;
  const token = await getSecret(store, TOKEN_KEY);
  if (!a || !token) throw new GraphError("Conecte o WhatsApp da loja antes.", null, 409);
  return { waba: a.waba_id, token };
}

interface NewTemplate { name: string; kind: string; label: string; category: "UTILITY" | "MARKETING"; body: string; examples: string[]; buttonText?: string | null; buttonUrl?: string | null }

/** Cria o modelo na conta da loja e grava o estado. Aviso que já existe lá: só busca o estado. */
export async function createTemplate(store: string, t: NewTemplate) {
  const sql = (await ready())!;
  const { waba, token } = await account(store);
  const components: object[] = [{ type: "BODY", text: t.body, ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}) }];
  if (t.category === "MARKETING") components.push({ type: "FOOTER", text: OPT_OUT_FOOTER });
  if (t.buttonText && t.buttonUrl) components.push({ type: "BUTTONS", buttons: [{ type: "URL", text: t.buttonText, url: t.buttonUrl }] });
  let meta: { id?: string; status?: string; category?: string };
  try {
    meta = await graph(`/${waba}/message_templates`, { token, body: { name: t.name, language: "pt_BR", category: t.category, components } });
  } catch (e) {
    if (!(e instanceof GraphError) || t.category === "MARKETING") throw e;
    // nome já usado na conta (loja reconectada): aproveita o que está lá
    const found = await graph<{ data?: { id: string; name: string; status: string; category: string; language: string }[] }>(
      `/${waba}/message_templates?name=${encodeURIComponent(t.name)}&fields=id,name,status,category,language`, { token });
    const hit = found.data?.find((x) => x.name === t.name && x.language === "pt_BR");
    if (!hit) throw e;
    meta = hit;
  }
  await sql`
    insert into wa_templates (store_slug, name, kind, label, category, body, button_text, button_url, meta_id, status)
    values (${store}, ${t.name}, ${t.kind}, ${t.label}, ${meta.category ?? t.category}, ${t.body}, ${t.buttonText ?? null}, ${t.buttonUrl ?? null}, ${meta.id ?? null}, ${meta.status ?? "PENDING"})
    on conflict (store_slug, name) do update set category = excluded.category, meta_id = excluded.meta_id, status = excluded.status, reason = null`;
}

/** Cria os avisos do pedido que ainda não existem. Devolve o primeiro erro, se houver. */
export async function ensureNotices(store: string): Promise<string | null> {
  const have = new Set((await listTemplates(store)).map((t) => t.name));
  let error: string | null = null;
  for (const n of NOTICES.filter((n) => !have.has(n.name))) {
    try {
      await createTemplate(store, { ...n, category: "UTILITY", examples: ["Maria", "A-1234", "Pizzaria"] });
    } catch (e) {
      error ??= `${n.label}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  return error;
}

/** Atualiza o estado de aprovação pelo que está na Meta. */
export async function refreshTemplates(store: string) {
  const sql = (await ready())!;
  const { waba, token } = await account(store);
  const r = await graph<{ data?: { id: string; name: string; status: string; category: string; language: string; rejected_reason?: string }[] }>(
    `/${waba}/message_templates?fields=id,name,status,category,language,rejected_reason&limit=200`, { token });
  for (const t of r.data ?? []) {
    if (t.language !== "pt_BR") continue;
    await sql`update wa_templates set status = ${t.status}, category = ${t.category}, meta_id = ${t.id},
      reason = ${t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null} where store_slug = ${store} and name = ${t.name}`;
  }
}
