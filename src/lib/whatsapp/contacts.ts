// Contatos das conversas, ligados ao cadastro de clientes pelo telefone. Só no servidor.

import { ready } from "@/lib/db";
import { localBr, phoneKey } from "./phone";

/** Cria ou atualiza o contato e devolve o id. */
export async function upsertContact(store: string, waId: string, names: { profile?: string | null; saved?: string | null } = {}): Promise<number> {
  const sql = (await ready())!;
  const key = phoneKey(waId);
  const br = localBr(waId) ? key : null;
  const [row] = await sql<{ id: string }[]>`
    insert into wa_contacts (store_slug, wa_id, phone_key, profile_name, saved_name, customer_id)
    values (${store}, ${waId}, ${key}, ${names.profile ?? null}, ${names.saved ?? null},
      (select id from customers where store_slug = ${store} and left(phone, 2) || right(phone, 8) = ${br} order by updated_at desc limit 1))
    on conflict (store_slug, phone_key) do update set
      profile_name = coalesce(excluded.profile_name, wa_contacts.profile_name),
      saved_name = coalesce(excluded.saved_name, wa_contacts.saved_name),
      customer_id = coalesce(excluded.customer_id, wa_contacts.customer_id)
    returning id`;
  return Number(row.id);
}

/** Atualiza a linha da conversa (última mensagem, não lidas, janela de 24 h). */
export async function touchContact(id: number, m: { at: Date; preview: string; inbound: boolean; unread?: "mais" | "zera" }) {
  const sql = (await ready())!;
  await sql`
    update wa_contacts set
      last_text = case when last_message_at is null or ${m.at}::timestamptz >= last_message_at then ${m.preview.slice(0, 120)} else last_text end,
      last_message_at = greatest(last_message_at, ${m.at}::timestamptz),
      last_inbound_at = case when ${m.inbound}::boolean then greatest(last_inbound_at, ${m.at}::timestamptz) else last_inbound_at end,
      unread = case ${m.unread ?? ""}::text when 'mais' then unread + 1 when 'zera' then 0 else unread end
    where id = ${id}`;
}

const TYPE_LABEL: Record<string, string> = {
  image: "Imagem", audio: "Áudio", video: "Vídeo", document: "Documento", sticker: "Figurinha", location: "Localização",
  contacts: "Contato", media_placeholder: "Mídia", unsupported: "Mensagem sem suporte na API",
};
export const preview = (type: string, text: string | null) => text || TYPE_LABEL[type] || "Mensagem";
