// Webhooks do WhatsApp: grava o aviso (dedupe pelo conteúdo), responde e processa depois. O conteúdo
// é apagado assim que processado. Tudo aqui pode repetir sem duplicar. Só no servidor.
// Formatos conforme docs/whatsapp-api.md; campo que não vier é ignorado.

import { createHash } from "node:crypto";
import { after } from "next/server";
import { tirarCartao } from "@/lib/atendente/texto";
import { ready } from "@/lib/db";
import { getCurrentStore } from "@/lib/data";
import { dropConnection } from "./account";
import { atender, humanoRespondeu } from "./atendente";
import { preview, touchContact, upsertContact } from "./contacts";
import { waOn } from "./graph";
import { flushWhatsApp, soon } from "./outbox";
import { localBr, phoneKey } from "./phone";

const MAX_ATTEMPTS = 10;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null);
const when = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
};

export async function recordEvent(body: Buffer, data: unknown) {
  const sql = await ready();
  if (!sql) throw new Error("sem_banco");
  await sql`insert into wa_events (id, payload) values (${createHash("sha256").update(body).digest("hex")}, ${sql.json(data as never)}) on conflict (id) do nothing`;
}

export async function processEvents(limit = 50) {
  const sql = await ready();
  if (!sql) return;
  const rows = await sql<{ id: string }[]>`
    select id from wa_events where processed_at is null and attempts < ${MAX_ATTEMPTS} and (claimed_until is null or claimed_until < now())
    order by received_at limit ${limit}`;
  for (const { id } of rows) {
    const [e] = await sql<{ payload: unknown; late: boolean }[]>`
      update wa_events set claimed_until = now() + interval '1 minute'
      where id = ${id} and processed_at is null and (claimed_until is null or claimed_until < now())
      returning payload, received_at < now() - interval '2 minutes' as late`;
    if (!e) continue;
    try {
      await handle(e.payload, e.late);
      await sql`update wa_events set processed_at = now(), claimed_until = null, error = null, payload = null where id = ${id}`;
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      if (msg !== "status_sem_mensagem") console.error("[whatsapp] evento", err);
      await sql`update wa_events set attempts = attempts + 1, claimed_until = null, error = ${msg} where id = ${id}`;
    }
  }
  // depois de gravar tudo, o atendente responde o que ficou pendente
  await atender();
}

async function handle(payload: unknown, late: boolean) {
  const sql = (await ready())!;
  let unknownStatus = false;
  for (const entry of arr(obj(payload).entry)) {
    for (const change of arr(entry.changes)) {
      const field = str(change.field);
      const value = obj(change.value);
      const waba = str(entry.id) ?? str(obj(value.waba_info).waba_id);
      const pnid = str(obj(value.metadata).phone_number_id);
      if (field === "message_template_status_update") {
        const name = str(value.message_template_name);
        const reason = str(value.reason);
        if (name) await sql`
          update wa_templates set status = ${str(value.event) ?? "PENDING"}, reason = ${reason && reason !== "NONE" ? reason : null}
          where name = ${name} and store_slug in (select store_slug from wa_accounts where waba_id = ${waba})`;
        continue;
      }
      if (field === "account_update") {
        const event = str(value.event);
        const target = str(obj(value.waba_info).waba_id) ?? waba;
        if (event !== "PARTNER_REMOVED" && event !== "ACCOUNT_OFFBOARDED") continue;
        for (const a of await sql<{ store_slug: string }[]>`select store_slug from wa_accounts where waba_id = ${target}`) {
          await dropConnection(a.store_slug);
          await sql`update wa_accounts set status = 'desconectado', error = 'O Fornum foi desconectado pela Meta ou pelo app do celular. Conecte de novo.' where store_slug = ${a.store_slug}`;
        }
        continue;
      }
      const [a] = await sql<{ store_slug: string }[]>`select store_slug from wa_accounts where phone_number_id = ${pnid} and status <> 'desconectado'`;
      if (!a) continue;
      const store = a.store_slug;
      const profiles = new Map(arr(value.contacts).map((c) => [str(c.wa_id) ?? str(c.user_id), str(obj(c.profile).name)]));
      if (field === "messages") {
        for (const m of arr(value.messages)) {
          const from = str(m.from) ?? str(m.from_user_id);
          if (from) await incoming(store, from, profiles.get(from) ?? null, m);
        }
        for (const s of arr(value.statuses)) if (!(await status(store, s))) unknownStatus = true;
      } else if (field === "smb_message_echoes") {
        for (const m of arr(value.message_echoes)) {
          const to = str(m.to) ?? str(m.to_user_id);
          if (to) await echo(store, to, m);
        }
      } else if (field === "smb_app_state_sync") {
        for (const s of arr(value.state_sync)) {
          const c = obj(s.contact);
          const phone = str(c.phone_number)?.replace(/\D/g, "");
          if (str(s.type) === "contact" && phone && str(s.action) !== "remove") await upsertContact(store, phone, { saved: str(c.full_name) ?? str(c.first_name) });
        }
      } else if (field === "history") {
        await history(store, arr(value.history));
      } else if (field === "user_preferences") {
        // a pessoa parou as promoções pelo próprio WhatsApp
        for (const p of arr(value.user_preferences)) {
          const from = str(p.wa_id);
          if (from && str(p.category) === "marketing_messages" && str(p.value) === "stop") await optOut(store, await upsertContact(store, from), from);
        }
      }
    }
  }
  // o aviso de entrega pode chegar antes de o envio ser gravado: tenta mais tarde
  if (unknownStatus && !late) throw new Error("status_sem_mensagem");
}

/** Da mídia fica só o id e o tipo (e a legenda, que é texto da conversa). */
function content(m: Obj): { type: string; text: string | null; media: string | null } {
  const type = str(m.type) ?? "unsupported";
  const part = obj(m[type]);
  const media = ["image", "audio", "video", "document", "sticker"].includes(type) ? str(part.id) : null;
  let text: string | null = null;
  if (type === "text") text = str(part.body);
  else if (type === "button") text = str(part.text);
  else if (type === "interactive") text = str(obj(part.button_reply).title) ?? str(obj(part.list_reply).title);
  else if (type === "location") text = `Localização: ${[str(part.name), str(part.address)].filter(Boolean).join(", ") || `${str(part.latitude)}, ${str(part.longitude)}`}`;
  else if (type === "reaction") text = str(part.emoji) ? `Reagiu com ${str(part.emoji)}` : null;
  else if (media) text = str(part.caption);
  // número de cartão não é guardado
  return { type, text: text && tirarCartao(text).texto, media };
}

/** Grava a mensagem; devolve false se ela já estava lá. */
async function insert(store: string, contact: number, m: Obj, dir: "in" | "out", source: "cliente" | "celular", state: string | null, pendente = false) {
  const sql = (await ready())!;
  const c = content(m);
  const r = await sql`
    insert into wa_messages (store_slug, contact_id, wamid, direction, source, type, text, media_id, status, at, atendente_pendente)
    values (${store}, ${contact}, ${str(m.id)}, ${dir}, ${source}, ${c.type}, ${c.text}, ${c.media}, ${state}, ${when(m.timestamp)}, ${pendente})
    on conflict (wamid) do nothing`;
  // histórico: a mídia chega num segundo aviso, depois do "media_placeholder"
  if (!r.count && c.media) await sql`update wa_messages set type = ${c.type}, media_id = ${c.media}, text = coalesce(text, ${c.text}) where wamid = ${str(m.id)} and type = 'media_placeholder'`;
  return r.count > 0;
}

const OPT_OUT = /^(sair|parar|cancelar)$/;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim();

async function incoming(store: string, from: string, profile: string | null, m: Obj) {
  if (!str(m.id)) return;
  const contact = await upsertContact(store, from, { profile });
  const c = content(m);
  const sair = !!c.text && OPT_OUT.test(plain(c.text));
  // SAIR, PARAR e CANCELAR têm o tratamento próprio e não vão para o atendente
  if (await insert(store, contact, m, "in", "cliente", null, !sair && c.type !== "reaction")) await touchContact(contact, { at: when(m.timestamp), preview: preview(c.type, c.text), inbound: true, unread: "mais" });
  if (sair) await optOut(store, contact, from, str(m.id)!);
}

/** Sai das campanhas e desliga o aceite de promoções. A data do pedido de saída fica no contato. `reply` confirma na conversa. */
async function optOut(store: string, contact: number, waId: string, reply?: string) {
  const sql = (await ready())!;
  await sql`update wa_contacts set opted_out_at = coalesce(opted_out_at, now()) where id = ${contact}`;
  if (localBr(waId)) await sql`
    update customers set marketing_opt_in = false, opt_in_at = null, opt_in_text = null, updated_at = now()
    where store_slug = ${store} and left(phone, 2) || right(phone, 8) = ${phoneKey(waId)} and marketing_opt_in`;
  await sql`update wa_outbox set status = 'cancelado', last_error = 'A pessoa pediu para sair' where store_slug = ${store} and kind = 'campanha' and status = 'pendente'
    and right(phone, 8) = ${waId.slice(-8)}`;
  if (!reply) return;
  // CANCELAR também pode ser sobre um pedido: a resposta abre o caminho
  const text = `Pronto, você não vai mais receber promoções da ${(await getCurrentStore()).name}. Os avisos dos seus pedidos continuam. Se você queria cancelar um pedido, é só escrever aqui.`;
  await sql`
    insert into wa_outbox (store_slug, kind, dedupe, phone, text, expires_at)
    values (${store}, 'descadastro', ${`sair:${reply}`}, ${waId}, ${text}, now() + interval '23 hours')
    on conflict (store_slug, dedupe) do nothing`;
  soon();
}

const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, played: 3 };

async function status(store: string, s: Obj): Promise<boolean> {
  const sql = (await ready())!;
  const id = str(s.id);
  const state = str(s.status)?.toLowerCase();
  if (!id || !state) return true;
  const [row] = await sql<{ status: string | null; contact_id: string }[]>`select status, contact_id from wa_messages where wamid = ${id} and store_slug = ${store}`;
  if (!row) return false;
  if (state === "failed") {
    const err = arr(s.errors)[0] ?? {};
    const why = str(obj(err.error_data).details) ?? str(err.title) ?? "Não entregue";
    await sql`update wa_messages set status = 'failed', error = ${`${why}${err.code ? ` (código ${str(err.code)})` : ""}`} where wamid = ${id}`;
    // 131050: a pessoa não quer mais marketing desta empresa
    if (Number(err.code) === 131050) await sql`update wa_contacts set opted_out_at = coalesce(opted_out_at, now()) where id = ${row.contact_id}`;
  } else if (state in RANK && RANK[state] > (RANK[row.status ?? ""] ?? 0)) {
    await sql`update wa_messages set status = ${state === "played" ? "read" : state} where wamid = ${id} and coalesce(status, '') <> 'failed'`;
  }
  return true;
}

async function echo(store: string, to: string, m: Obj) {
  const sql = (await ready())!;
  const type = str(m.type);
  // apagou ou editou no celular
  if (type === "revoke") {
    await sql`update wa_messages set text = 'Mensagem apagada', type = 'text', media_id = null where wamid = ${str(obj(m.revoke).original_message_id)} and store_slug = ${store}`;
    return;
  }
  if (type === "edit") {
    const e = obj(m.edit);
    const next = content(obj(e.message));
    await sql`update wa_messages set text = coalesce(${next.text}, text) where wamid = ${str(e.original_message_id)} and store_slug = ${store}`;
    return;
  }
  if (!str(m.id)) return;
  const contact = await upsertContact(store, to);
  const c = content(m);
  // só o que é novo: o que o próprio Fornum ou o atendente mandou já está gravado e não conta como pessoa
  if (await insert(store, contact, m, "out", "celular", "sent")) {
    await touchContact(contact, { at: when(m.timestamp), preview: preview(c.type, c.text), inbound: false, unread: "zera" });
    if (c.type === "reaction" || Date.now() - when(m.timestamp).getTime() > 86_400_000) return;
    const [w] = await sql<{ wa_id: string }[]>`select wa_id from wa_contacts where id = ${contact}`;
    await humanoRespondeu(store, w.wa_id, preview(c.type, c.text));
  }
}

/** Coexistência: conversas dos últimos meses, mandadas pelo app do celular depois da conexão. */
async function history(store: string, chunks: Obj[]) {
  const sql = (await ready())!;
  for (const chunk of chunks) {
    if (arr(chunk.errors).some((e) => Number(e.code) === 2593109)) {
      await sql`update wa_accounts set history_declined = true, status = 'conectado' where store_slug = ${store}`;
      continue;
    }
    for (const thread of arr(chunk.threads)) {
      const user = str(thread.id);
      if (!user) continue;
      const contact = await upsertContact(store, user);
      for (const m of arr(thread.messages)) {
        if (!str(m.id)) continue;
        const inbound = str(m.from) === user;
        const state = str(obj(m.history_context).status)?.toLowerCase() ?? null;
        const c = content(m);
        if (await insert(store, contact, m, inbound ? "in" : "out", inbound ? "cliente" : "celular", inbound ? null : state === "error" ? "failed" : state))
          await touchContact(contact, { at: when(m.timestamp), preview: preview(c.type, c.text), inbound });
      }
    }
    const progress = Number(obj(chunk.metadata).progress);
    if (Number.isFinite(progress)) await sql`
      update wa_accounts set history_progress = greatest(history_progress, ${Math.min(100, Math.round(progress))}::int),
        status = case when ${progress >= 100}::boolean and status = 'sincronizando' then 'conectado' else status end
      where store_slug = ${store}`;
  }
}

let lastPoll = 0;
/** Quadro aberto: reprocessa o que ficou para trás e adianta a fila (no máximo 1 vez a cada 30 s por servidor). */
export function whatsappOnPoll(store: string) {
  if (!waOn() || Date.now() - lastPoll < 30_000) return;
  lastPoll = Date.now();
  try {
    after(() => processEvents().then(() => flushWhatsApp(20, store)).then(() => undefined, (e) => console.error("[whatsapp] ciclo", e)));
  } catch {
    /* fora de uma requisição: deixa para o próximo ciclo */
  }
}
