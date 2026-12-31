// Conversas do painel ao lado do quadro. Só no servidor.

import { ready } from "@/lib/db";
import { staffCustomer } from "@/lib/data/orders";
import { humanoRespondeu } from "./atendente";
import { customerPhone, showPhone } from "./phone";
import { recordOutgoing } from "./outbox";
import { isTestAccount, storeToken } from "./test-mode";
import { postMessage } from "./token";
import { WINDOW_CLOSED, type InboxContact, type InboxMessage, type InboxThread, TEST_WINDOW } from "./types";

interface Row {
  id: string; wa_id: string; profile_name: string | null; saved_name: string | null; last_text: string | null; last_message_at: Date; unread: number; open: boolean; opted_out_at: Date | null;
  customer_id: string | null; first_name: string | null; last_name: string | null; phone: string | null; marketing_opt_in: boolean | null;
  precisa: boolean; motivo: string | null;
}

async function rows(store: string, id?: number) {
  const sql = (await ready())!;
  // o cadastro é procurado na hora: cliente que se cadastrou depois da conversa já aparece com o nome
  return sql<Row[]>`
    select w.id, w.wa_id, w.profile_name, w.saved_name, w.last_text, w.last_message_at, w.unread, w.opted_out_at,
      coalesce(w.last_inbound_at > now() - interval '24 hours', false) as open,
      c.id as customer_id, c.first_name, c.last_name, c.phone, c.marketing_opt_in,
      a.id is not null as precisa, a.handoff_motivo as motivo
    from wa_contacts w
    left join atendente_conversas a on a.store_slug = w.store_slug and a.canal = 'whatsapp' and a.wa_id = w.wa_id and a.precisa_atendimento
    left join lateral (
      select * from customers c where c.store_slug = w.store_slug and (c.id = w.customer_id or left(c.phone, 2) || right(c.phone, 8) = w.phone_key)
      order by c.updated_at desc limit 1) c on true
    where w.store_slug = ${store} and w.last_message_at is not null ${id ? sql`and w.id = ${id}` : sql``}
    order by (a.id is not null) desc, w.last_message_at desc limit 80`;
}

const toContact = (r: Row): InboxContact => ({
  id: Number(r.id),
  name: (r.customer_id ? `${r.first_name} ${r.last_name ?? ""}`.trim() : "") || r.saved_name || r.profile_name || showPhone(r.wa_id),
  phone: showPhone(r.wa_id),
  preview: r.last_text ?? "",
  at: r.last_message_at.toISOString(),
  unread: r.unread,
  registered: !!r.customer_id,
  needs: r.precisa,
  reason: r.precisa ? r.motivo : null,
});

export async function listContacts(store: string): Promise<InboxContact[]> {
  return [...(await rows(store))].map(toContact);
}

export async function getThread(store: string, id: number): Promise<InboxThread | null> {
  const sql = (await ready())!;
  const [r] = await rows(store, id);
  if (!r) return null;
  const messages = [...(await sql<{ id: string; direction: string; source: InboxMessage["source"]; type: string; text: string | null; status: string | null; error: string | null; order_code: string | null; at: Date }[]>`
    select * from (select id, direction, source, type, text, status, error, order_code, at from wa_messages where contact_id = ${id} and store_slug = ${store} order by at desc, id desc limit 150) m order by at, id`)];
  const orders = r.customer_id
    ? [...(await sql<{ code: string; status: string; total_cents: number; created_at: Date }[]>`
        select code, status, total_cents, created_at from orders where store_slug = ${store} and customer_id = ${r.customer_id} order by created_at desc limit 5`)]
    : [];
  return {
    contact: toContact(r),
    windowOpen: r.open,
    optedOut: !!r.opted_out_at,
    canRegister: !r.customer_id && !!customerPhone(r.wa_id),
    messages: messages.map((m) => ({ id: Number(m.id), out: m.direction === "out", source: m.source, type: m.type, text: m.text, status: m.status, error: m.error, order: m.order_code, at: m.at.toISOString() })),
    customer: r.customer_id
      ? {
          name: `${r.first_name} ${r.last_name ?? ""}`.trim(), phone: showPhone(r.phone!), marketingOptIn: !!r.marketing_opt_in,
          orders: orders.map((o) => ({ code: o.code, status: o.status, totalCents: o.total_cents, at: o.created_at.toISOString() })),
        }
      : null,
  };
}

export async function markRead(store: string, id: number) {
  const sql = (await ready())!;
  await sql`update wa_contacts set unread = 0 where id = ${id} and store_slug = ${store}`;
}

/** Resposta livre, só dentro da janela de 24 h. Devolve a mensagem de erro. */
export async function reply(store: string, id: number, text: string): Promise<string | null> {
  const sql = (await ready())!;
  const [c] = await sql<{ wa_id: string; open: boolean }[]>`
    select wa_id, coalesce(last_inbound_at > now() - interval '24 hours', false) as open from wa_contacts where id = ${id} and store_slug = ${store}`;
  if (!c) return "Conversa não encontrada.";
  if (!c.open) return (await isTestAccount(store)) ? TEST_WINDOW : WINDOW_CLOSED;
  const [a] = await sql<{ phone_number_id: string }[]>`select phone_number_id from wa_accounts where store_slug = ${store} and status <> 'desconectado'`;
  const token = await storeToken(store);
  if (!a || !token) return "O WhatsApp da loja está desconectado.";
  const res = await postMessage(store, token, a.phone_number_id, { to: c.wa_id, type: "text", text: { body: text } });
  await recordOutgoing(store, c.wa_id, { wamid: res.messages?.[0]?.id ?? null, text });
  await humanoRespondeu(store, c.wa_id, text);
  await markRead(store, id);
  return null;
}

/** Número de teste: manda o modelo hello_world, que toda conta de teste tem, e abre a conversa no painel. */
export async function sendHello(store: string, to: string): Promise<string | null> {
  const sql = (await ready())!;
  const [a] = await sql<{ phone_number_id: string }[]>`select phone_number_id from wa_accounts where store_slug = ${store} and teste and status <> 'desconectado'`;
  const token = await storeToken(store);
  if (!a || !token) return "O número de teste não está conectado.";
  const res = await postMessage(store, token, a.phone_number_id, { to, type: "template", template: { name: "hello_world", language: { code: "en_US" } } });
  await recordOutgoing(store, to, { wamid: res.messages?.[0]?.id ?? null, text: "Modelo hello_world (mensagem de exemplo da Meta)", type: "template" });
  return null;
}

export async function helloContact(store: string, id: number): Promise<string | null> {
  const sql = (await ready())!;
  const [c] = await sql<{ wa_id: string }[]>`select wa_id from wa_contacts where id = ${id} and store_slug = ${store}`;
  return c ? sendHello(store, c.wa_id) : "Conversa não encontrada.";
}

/** Contato novo vira cliente com o nome do perfil e o telefone. */
export async function registerContact(store: string, id: number): Promise<string | null> {
  const sql = (await ready())!;
  const [c] = await sql<{ wa_id: string; profile_name: string | null; saved_name: string | null }[]>`
    select wa_id, profile_name, saved_name from wa_contacts where id = ${id} and store_slug = ${store}`;
  const phone = c && customerPhone(c.wa_id);
  if (!phone) return "Não deu para cadastrar esse número.";
  const [first, ...rest] = (c.saved_name || c.profile_name || "Cliente").trim().slice(0, 80).split(/\s+/);
  const customer = await staffCustomer(store, first, rest.join(" "), phone);
  await sql`update wa_contacts set customer_id = ${customer} where id = ${id}`;
  return null;
}
