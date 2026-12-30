// Conexão do WhatsApp da loja: Cadastro Incorporado em coexistência (o app do celular continua funcionando).
// O token do negócio fica no Vault. Só no servidor. Referência: docs/whatsapp-api.md.

import { ready } from "@/lib/db";
import { getSecret, setSecret } from "@/lib/data/secrets";
import { graph, GraphError } from "./graph";
import { ensureRetryJob } from "./outbox";
import { ensureNotices, TOKEN_KEY, type NoticeKind } from "./templates";

export interface WaAccount {
  wabaId: string;
  phoneNumberId: string;
  phone: string;
  name: string;
  status: "conectado" | "sincronizando" | "erro" | "desconectado";
  error: string | null;
  coexistence: boolean;
  historyProgress: number;
  historyDeclined: boolean;
  notices: Partial<Record<NoticeKind, boolean>>;
  connectedAt: string;
  connectedBy: string | null;
}

export async function getAccount(store: string): Promise<WaAccount | null> {
  const sql = await ready();
  if (!sql) return null;
  const [a] = await sql<{
    waba_id: string; phone_number_id: string; display_phone: string; verified_name: string; status: WaAccount["status"]; error: string | null; coexistence: boolean;
    history_progress: number; history_declined: boolean; notices: WaAccount["notices"]; connected_at: Date; connected_by: string | null; stale: boolean;
  }[]>`select *, coalesce(sync_requested_at < now() - interval '24 hours', false) as stale from wa_accounts where store_slug = ${store}`;
  if (!a) return null;
  return {
    wabaId: a.waba_id, phoneNumberId: a.phone_number_id, phone: a.display_phone, name: a.verified_name,
    // passado um dia, a sincronização não vem mais: a conversa segue normal
    status: a.status === "sincronizando" && a.stale ? "conectado" : a.status,
    error: a.error, coexistence: a.coexistence, historyProgress: a.history_progress, historyDeclined: a.history_declined, notices: a.notices,
    connectedAt: a.connected_at.toISOString(), connectedBy: a.connected_by,
  };
}

interface PhoneNumber { id: string; display_phone_number?: string; verified_name?: string; is_on_biz_app?: boolean }

/** Troca o código do Cadastro Incorporado pelo token, assina os webhooks e pede a sincronização. Devolve a mensagem de erro. */
export async function connectAccount(store: string, input: { code: string; wabaId: string; phoneNumberId?: string | null }, by: string | null): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "Sem banco de dados.";
  const q = new URLSearchParams({ client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, code: input.code });
  const { access_token: token } = await graph<{ access_token?: string }>(`/oauth/access_token?${q}`);
  if (!token) return "A Meta não devolveu o acesso. Tente conectar de novo.";
  // os ids vêm do navegador: só vale o número que o token enxerga dentro daquela conta
  const list = await graph<{ data?: PhoneNumber[] }>(`/${input.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,is_on_biz_app,platform_type`, { token });
  const numbers = list.data ?? [];
  const number = input.phoneNumberId ? numbers.find((n) => n.id === input.phoneNumberId) : (numbers.find((n) => n.is_on_biz_app) ?? (numbers.length === 1 ? numbers[0] : undefined));
  if (!number) return "A Meta não mostrou o número dessa conta. Refaça a conexão escolhendo o número da loja.";
  const [other] = await sql`select 1 from wa_accounts where phone_number_id = ${number.id} and store_slug <> ${store}`;
  if (other) return "Esse número já está ligado a outra loja no Fornum.";
  await graph(`/${input.wabaId}/subscribed_apps`, { token, method: "POST" });
  await setSecret(store, TOKEN_KEY, token);
  const coex = number.is_on_biz_app !== false;
  // trocou de conta: os modelos antigos não existem na nova
  await sql`delete from wa_templates where store_slug = ${store} and exists (select 1 from wa_accounts where store_slug = ${store} and waba_id <> ${input.wabaId})`;
  await sql`
    insert into wa_accounts (store_slug, waba_id, phone_number_id, display_phone, verified_name, status, coexistence, connected_by)
    values (${store}, ${input.wabaId}, ${number.id}, ${number.display_phone_number ?? ""}, ${number.verified_name ?? ""}, ${coex ? "sincronizando" : "conectado"}, ${coex}, ${by})
    on conflict (store_slug) do update set waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id, display_phone = excluded.display_phone,
      verified_name = excluded.verified_name, status = excluded.status, coexistence = excluded.coexistence, connected_by = excluded.connected_by,
      connected_at = now(), error = null, sync_requested_at = null, history_progress = 0, history_declined = false`;
  if (coex) await syncPhone(store);
  const failed = await ensureNotices(store);
  if (failed) await sql`update wa_accounts set error = ${`Modelos de aviso: ${failed}`.slice(0, 400)} where store_slug = ${store}`;
  await ensureRetryJob();
  return null;
}

/** Coexistência: contatos e histórico do app do celular. A Meta aceita cada pedido uma vez, em até 24 h. */
export async function syncPhone(store: string) {
  const sql = (await ready())!;
  const a = await getAccount(store);
  const token = await getSecret(store, TOKEN_KEY);
  if (!a || !token) return;
  try {
    for (const sync_type of ["smb_app_state_sync", "history"]) {
      await graph(`/${a.phoneNumberId}/smb_app_data`, { token, body: { messaging_product: "whatsapp", sync_type } });
    }
    await sql`update wa_accounts set status = case when history_progress >= 100 or history_declined then 'conectado' else 'sincronizando' end,
      sync_requested_at = coalesce(sync_requested_at, now()), error = null where store_slug = ${store}`;
  } catch (e) {
    const why = e instanceof GraphError ? e.message : "sem resposta da Meta";
    await sql`update wa_accounts set status = 'erro', error = ${`Não deu para sincronizar contatos e histórico: ${why}`.slice(0, 400)} where store_slug = ${store}`;
  }
}

/** Tira o Fornum da conta. As conversas ficam até o fim do prazo de guarda. */
export async function disconnectAccount(store: string) {
  const sql = await ready();
  if (!sql) return;
  const a = await getAccount(store);
  const token = await getSecret(store, TOKEN_KEY);
  if (a && token) await graph(`/${a.wabaId}/subscribed_apps`, { token, method: "DELETE" }).catch((e) => console.error("[whatsapp] desinscrever", e));
  await dropConnection(store);
  await sql`delete from wa_accounts where store_slug = ${store}`;
  await sql`delete from wa_templates where store_slug = ${store}`;
}

/** Apaga o token e cancela o que ainda ia sair. */
export async function dropConnection(store: string) {
  const sql = (await ready())!;
  await setSecret(store, TOKEN_KEY, null);
  await sql`update wa_outbox set status = 'cancelado', last_error = 'WhatsApp desconectado' where store_slug = ${store} and status = 'pendente'`;
  await sql`update wa_campaigns set canceled_at = now() where store_slug = ${store} and canceled_at is null and scheduled_at > now()`;
}

export async function setNotice(store: string, kind: NoticeKind, on: boolean) {
  const sql = (await ready())!;
  await sql`update wa_accounts set notices = notices || ${sql.json({ [kind]: on })} where store_slug = ${store}`;
}
