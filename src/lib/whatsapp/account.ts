// Conexão do WhatsApp da loja: Cadastro Incorporado em coexistência (o app do celular continua funcionando).
// O token do negócio fica no Vault. Só no servidor. Referência: docs/whatsapp-api.md.

import { ready } from "@/lib/db";
import { getSecret, setSecret } from "@/lib/data/secrets";
import { graph, GraphError } from "./graph";
import { ensureRetryJob } from "./outbox";
import { ensureNotices, TOKEN_KEY, type NoticeKind } from "./templates";
import { storeToken, testEnv } from "./test-mode";
import { tokenExpiry } from "./token";
import { connectionState, type ConnectionState, type WaChoice } from "./types";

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
  /** quando o token da Meta vence; null: não vence */
  expiresAt: string | null;
  connection: ConnectionState;
  /** número de teste da Meta (modo de teste) */
  test: boolean;
}

export async function getAccount(store: string): Promise<WaAccount | null> {
  const sql = await ready();
  if (!sql) return null;
  const [a] = await sql<{
    waba_id: string; phone_number_id: string; display_phone: string; verified_name: string; status: WaAccount["status"]; error: string | null; coexistence: boolean;
    history_progress: number; history_declined: boolean; notices: WaAccount["notices"]; connected_at: Date; connected_by: string | null; stale: boolean;
    token_expira_em: Date | null; precisa_reconectar: boolean; teste: boolean;
  }[]>`select *, coalesce(sync_requested_at < now() - interval '24 hours', false) as stale from wa_accounts where store_slug = ${store}`;
  if (!a) return null;
  return {
    wabaId: a.waba_id, phoneNumberId: a.phone_number_id, phone: a.display_phone, name: a.verified_name,
    // passado um dia, a sincronização não vem mais: a conversa segue normal
    status: a.status === "sincronizando" && a.stale ? "conectado" : a.status,
    error: a.error, coexistence: a.coexistence, historyProgress: a.history_progress, historyDeclined: a.history_declined, notices: a.notices,
    connectedAt: a.connected_at.toISOString(), connectedBy: a.connected_by,
    expiresAt: a.token_expira_em?.toISOString() ?? null, connection: connectionState(a.token_expira_em, a.precisa_reconectar),
    test: a.teste,
  };
}

interface PhoneNumber { id: string; display_phone_number?: string; verified_name?: string; is_on_biz_app?: boolean }

type Current = { waba_id: string; phone_number_id: string; display_phone: string } | undefined;
/** null: conectou. escolher: há mais de um número possível e o Administrador precisa confirmar um. */
export type ConnectResult = { erro: string } | { escolher: WaChoice[] } | null;

const PENDING_KEY = "whatsapp_pendente";
const PENDING_MS = 10 * 60_000;
/** Acesso já trocado, esperando a escolha do número. Só no servidor, cifrado, por poucos minutos. */
interface Pending { token: string; expires: string | null; by: string | null; until: number; choices: WaChoice[] }

const NO_ACCOUNT = "A Meta não informou qual conta do WhatsApp conectar. Clique em Conectar de novo e, na janela da Meta, escolha Editar configurações e selecione a conta do número.";
const sameAccount = (phone: string) => `Para reconectar, escolha a mesma conta e o mesmo número (${phone}). Para trocar de número, desconecte antes.`;
/** A conta de teste que a Meta cria para o app usa números +1 555. */
const isMetaTest = (n: PhoneNumber) => (n.display_phone_number ?? "").replace(/\D/g, "").startsWith("1555");
/** Sem número indicado: o do app do celular, ou o único da conta. */
const pick = (numbers: PhoneNumber[]) => numbers.find((n) => n.is_on_biz_app) ?? (numbers.length === 1 ? numbers[0] : undefined);

async function listNumbers(wabaId: string, token: string): Promise<PhoneNumber[]> {
  const list = await graph<{ data?: PhoneNumber[] }>(`/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,is_on_biz_app,platform_type`, { token });
  return list.data ?? [];
}

async function currentAccount(store: string): Promise<Current> {
  const sql = (await ready())!;
  const [current] = await sql<NonNullable<Current>[]>`
    select waba_id, phone_number_id, display_phone from wa_accounts where store_slug = ${store} and status <> 'desconectado'`;
  return current;
}

/** Contas do WhatsApp que o token enxerga, com os números de cada uma. */
async function grantedAccounts(token: string): Promise<{ wabaId: string; numbers: PhoneNumber[] }[]> {
  const q = new URLSearchParams({ input_token: token, access_token: `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}` });
  const info = await graph<{ data?: { granular_scopes?: { scope?: string; target_ids?: string[] }[] } }>(`/debug_token?${q}`).catch((e) => {
    console.error("[whatsapp] debug_token", e instanceof Error ? e.message : e);
    return null;
  });
  const ids = [...new Set((info?.data?.granular_scopes ?? []).filter((s) => s.scope === "whatsapp_business_management").flatMap((s) => s.target_ids ?? []))];
  const results = await Promise.allSettled(ids.map(async (wabaId) => ({ wabaId, numbers: await listNumbers(wabaId, token) })));
  const found = results.flatMap((r) => (r.status === "fulfilled" && r.value.numbers.length ? [r.value] : []));
  const failed = results.find((r) => r.status === "rejected");
  if (!found.length && failed) throw failed.reason;
  // a conta de teste da Meta nunca entra sozinha: sem conta real, a tela pede para escolher a conta
  return found.filter((a) => !a.numbers.every(isMetaTest));
}

/**
 * Troca o código do Cadastro Incorporado pelo token, assina os webhooks e pede a sincronização.
 * Sem wabaId (a Meta pula o evento quando o app já foi autorizado), a conta sai das permissões do token.
 * Com a conta já ligada é uma reconexão: só o token e a validade mudam.
 */
/** Endereços do próprio Fornum que a Meta pode ter ligado ao código (quando o SDK cai para redirecionamento). */
function redirectCandidates(pageUrl?: string): string[] {
  if (!pageUrl) return [];
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== "https:" || !(u.hostname === "fornum.com.br" || u.hostname.endsWith(".fornum.com.br"))) return [];
    u.hash = "";
    return [...new Set([u.toString(), `${u.origin}${u.pathname}`, `${u.origin}/`])];
  } catch {
    return [];
  }
}

/** Troca o código como a documentação manda; só se a Meta reclamar do redirect_uri, tenta com o endereço da página (o código não é gasto). */
async function exchangeCode(code: string, pageUrl?: string) {
  const base = { client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, code };
  const tries: (string | undefined)[] = [undefined, ...redirectCandidates(pageUrl)];
  let last: unknown;
  for (const redirect_uri of tries) {
    const q = new URLSearchParams(redirect_uri ? { ...base, redirect_uri } : base);
    try {
      return await graph<{ access_token?: string; expires_in?: number }>(`/oauth/access_token?${q}`);
    } catch (e) {
      last = e;
      const msg = e instanceof Error ? e.message : "";
      if (!/verification code|redirect_uri/i.test(msg)) throw e;
    }
  }
  throw last;
}

export async function connectAccount(store: string, input: { code: string; wabaId?: string; phoneNumberId?: string | null; pageUrl?: string }, by: string | null): Promise<ConnectResult> {
  const sql = await ready();
  if (!sql) return { erro: "Sem banco de dados." };
  await dropPending(store);
  const { access_token: token, expires_in } = await exchangeCode(input.code, input.pageUrl);
  if (!token) return { erro: "A Meta não devolveu o acesso. Tente conectar de novo." };
  const expires = await tokenExpiry(token, expires_in);
  const current = await currentAccount(store);

  if (input.wabaId) {
    // os ids vêm do navegador: só vale o número que o token enxerga dentro daquela conta
    const numbers = await listNumbers(input.wabaId, token);
    const wanted = input.phoneNumberId ?? numbers.find((n) => n.id === current?.phone_number_id)?.id;
    const number = wanted ? numbers.find((n) => n.id === wanted) : pick(numbers);
    if (!number) return { erro: "A Meta não mostrou o número dessa conta. Refaça a conexão escolhendo o número da loja." };
    return linkNumber(store, { token, expires, wabaId: input.wabaId, number }, by);
  }

  const accounts = await grantedAccounts(token);
  if (!accounts.length) return { erro: NO_ACCOUNT };
  if (current) {
    const number = accounts.find((a) => a.wabaId === current.waba_id)?.numbers.find((n) => n.id === current.phone_number_id);
    return number ? linkNumber(store, { token, expires, wabaId: current.waba_id, number }, by) : { erro: sameAccount(current.display_phone) };
  }
  const only = accounts.length === 1 ? pick(accounts[0].numbers) : undefined;
  if (only) return linkNumber(store, { token, expires, wabaId: accounts[0].wabaId, number: only }, by);
  const choices = accounts.flatMap((a) => a.numbers.map((n) => ({ wabaId: a.wabaId, phoneNumberId: n.id, phone: n.display_phone_number ?? "", name: n.verified_name ?? "" })));
  const pending: Pending = { token, expires: expires?.toISOString() ?? null, by, until: Date.now() + PENDING_MS, choices };
  await setSecret(store, PENDING_KEY, JSON.stringify(pending));
  return { escolher: choices };
}

/** Conclui a conexão com o número escolhido na lista, sem trocar o código de novo. */
export async function chooseNumber(store: string, wabaId: string, phoneNumberId: string, by: string | null): Promise<ConnectResult> {
  const raw = await getSecret(store, PENDING_KEY);
  const p = raw ? (JSON.parse(raw) as Pending) : null;
  if (!p || p.until < Date.now() || p.by !== by) {
    if (p && p.until < Date.now()) await dropPending(store);
    return { erro: "A escolha expirou. Clique em Conectar de novo." };
  }
  if (!p.choices.some((c) => c.wabaId === wabaId && c.phoneNumberId === phoneNumberId)) return { erro: "Escolha um dos números da lista." };
  const number = (await listNumbers(wabaId, p.token)).find((n) => n.id === phoneNumberId);
  if (!number) return { erro: "A Meta não mostrou o número dessa conta. Clique em Conectar de novo." };
  const result = await linkNumber(store, { token: p.token, expires: p.expires ? new Date(p.expires) : null, wabaId, number }, by);
  if (!result) await dropPending(store);
  return result;
}

export async function dropPending(store: string) {
  await setSecret(store, PENDING_KEY, null);
}

async function linkNumber(store: string, input: { token: string; expires: Date | null; wabaId: string; number: PhoneNumber }, by: string | null): Promise<ConnectResult> {
  const sql = (await ready())!;
  const { token, expires, number } = input;
  const current = await currentAccount(store);
  if (current && (current.phone_number_id !== number.id || current.waba_id !== input.wabaId)) return { erro: sameAccount(current.display_phone) };
  const [other] = await sql`select 1 from wa_accounts where phone_number_id = ${number.id} and store_slug <> ${store}`;
  if (other) return { erro: "Esse número já está ligado a outra loja no Fornum." };
  await graph(`/${input.wabaId}/subscribed_apps`, { token, method: "POST" });
  await setSecret(store, TOKEN_KEY, token);
  if (current) {
    // a Meta aceita a sincronização uma vez só: na reconexão ela não é pedida de novo
    await sql`update wa_accounts set token_expira_em = ${expires}, precisa_reconectar = false, teste = false, connected_at = now(), connected_by = ${by},
      error = case when status = 'erro' then error end where store_slug = ${store}`;
    await finishSetup(store);
    return null;
  }
  const coex = number.is_on_biz_app !== false;
  // trocou de conta: os modelos antigos não existem na nova
  await sql`delete from wa_templates where store_slug = ${store} and exists (select 1 from wa_accounts where store_slug = ${store} and waba_id <> ${input.wabaId})`;
  await sql`
    insert into wa_accounts (store_slug, waba_id, phone_number_id, display_phone, verified_name, status, coexistence, connected_by, token_expira_em)
    values (${store}, ${input.wabaId}, ${number.id}, ${number.display_phone_number ?? ""}, ${number.verified_name ?? ""}, ${coex ? "sincronizando" : "conectado"}, ${coex}, ${by}, ${expires})
    on conflict (store_slug) do update set waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id, display_phone = excluded.display_phone,
      verified_name = excluded.verified_name, status = excluded.status, coexistence = excluded.coexistence, connected_by = excluded.connected_by,
      connected_at = now(), token_expira_em = excluded.token_expira_em, precisa_reconectar = false, teste = false, error = null, sync_requested_at = null, history_progress = 0, history_declined = false`;
  if (coex) await syncPhone(store);
  await finishSetup(store);
  return null;
}

/**
 * Liga o número de teste da Meta sem o Cadastro Incorporado: token, número e conta vêm das variáveis.
 * O token não é copiado para o banco (storeToken lê da variável). Conta real conectada não é trocada.
 */
export async function connectTest(store: string, by: string | null): Promise<string | null> {
  const env = testEnv();
  const sql = await ready();
  if (!env || !sql) return "O modo de teste não está ligado no servidor.";
  const { token, wabaId, phoneNumberId } = env;
  const [a] = await sql<{ teste: boolean }[]>`select teste from wa_accounts where store_slug = ${store} and status <> 'desconectado'`;
  if (a && !a.teste) return "Desconecte o número atual antes de usar o número de teste.";
  const number = (await listNumbers(wabaId, token)).find((n) => n.id === phoneNumberId);
  if (!number) return "O número de WHATSAPP_TEST_PHONE_NUMBER_ID não pertence à conta de WHATSAPP_TEST_WABA_ID.";
  const [other] = await sql`select 1 from wa_accounts where phone_number_id = ${number.id} and store_slug <> ${store}`;
  if (other) return "Esse número já está ligado a outra loja no Fornum.";
  const apps = await graph<{ data?: { whatsapp_business_api_data?: { id?: string } }[] }>(`/${wabaId}/subscribed_apps`, { token });
  if (!apps.data?.some((x) => x.whatsapp_business_api_data?.id === process.env.META_APP_ID)) await graph(`/${wabaId}/subscribed_apps`, { token, method: "POST" });
  await dropPending(store);
  await setSecret(store, TOKEN_KEY, null);
  await sql`delete from wa_templates where store_slug = ${store} and exists (select 1 from wa_accounts where store_slug = ${store} and waba_id <> ${wabaId})`;
  await sql`
    insert into wa_accounts (store_slug, waba_id, phone_number_id, display_phone, verified_name, status, coexistence, connected_by, teste)
    values (${store}, ${wabaId}, ${number.id}, ${number.display_phone_number ?? ""}, ${number.verified_name ?? ""}, 'conectado', false, ${by}, true)
    on conflict (store_slug) do update set waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id, display_phone = excluded.display_phone,
      verified_name = excluded.verified_name, status = 'conectado', coexistence = false, connected_by = excluded.connected_by, teste = true,
      connected_at = now(), token_expira_em = null, precisa_reconectar = false, error = null, sync_requested_at = null, history_progress = 0, history_declined = false`;
  await finishSetup(store);
  return null;
}

async function finishSetup(store: string) {
  const sql = (await ready())!;
  const failed = await ensureNotices(store);
  if (failed) await sql`update wa_accounts set error = ${`Modelos de aviso: ${failed}`.slice(0, 400)} where store_slug = ${store}`;
  await ensureRetryJob();
}

/** Coexistência: contatos e histórico do app do celular. A Meta aceita cada pedido uma vez, em até 24 h. */
export async function syncPhone(store: string) {
  const sql = (await ready())!;
  const a = await getAccount(store);
  const token = await storeToken(store);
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
  const token = await storeToken(store);
  if (a && token) await graph(`/${a.wabaId}/subscribed_apps`, { token, method: "DELETE" }).catch((e) => console.error("[whatsapp] desinscrever", e));
  await dropConnection(store);
  await sql`delete from wa_accounts where store_slug = ${store}`;
  await sql`delete from wa_templates where store_slug = ${store}`;
}

/** Apaga o token e cancela o que ainda ia sair. */
export async function dropConnection(store: string) {
  const sql = (await ready())!;
  await setSecret(store, TOKEN_KEY, null);
  await dropPending(store);
  await sql`update wa_outbox set status = 'cancelado', last_error = 'WhatsApp desconectado' where store_slug = ${store} and status = 'pendente'`;
  await sql`update wa_campaigns set canceled_at = now() where store_slug = ${store} and canceled_at is null and scheduled_at > now()`;
}

export async function setNotice(store: string, kind: NoticeKind, on: boolean) {
  const sql = (await ready())!;
  await sql`update wa_accounts set notices = notices || ${sql.json({ [kind]: on })} where store_slug = ${store}`;
}
