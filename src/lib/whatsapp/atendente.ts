// Ponte entre o webhook do WhatsApp e o atendente com IA. Só no servidor.
// Mensagem recebida fica marcada como pendente; uma trava por contato garante uma resposta por vez, e o que
// chegar em sequência é respondido junto. A resposta sai pela fila de saída, com a origem "atendente".

import { historicoDaConversa, passarParaPessoa, pausarPorRespostaHumana, responderMensagem, resolverPorNumero, temChave, temConversa } from "@/lib/atendente";
import { atendenteDe } from "@/lib/atendente/config";
import { getFlags } from "@/lib/data/flags";
import { ready } from "@/lib/db";
import { waOn } from "./graph";
import { flushWhatsApp } from "./outbox";

/** Espera antes de responder, para juntar as mensagens que o cliente manda em sequência. */
const espera = () => Number(process.env.ATENDENTE_ESPERA_MS ?? 3000);

const ANEXOS: Record<string, string> = {
  audio: "Áudio", image: "Foto", location: "Localização", document: "Documento", video: "Vídeo", contacts: "Contato", unsupported: "Anexo",
};
const TEXTOS = new Set(["text", "button", "interactive"]);

interface Contato { wa_id: string; nome: string; aberta: boolean; fim_janela: Date | null }
interface Pendente { id: string; wamid: string; type: string; text: string | null }

export async function atender(limite = 10) {
  const sql = await ready();
  if (!sql || !waOn()) return;
  const contatos = await sql<{ store_slug: string; contact_id: string }[]>`
    select distinct store_slug, contact_id from wa_messages where atendente_pendente limit ${limite}`;
  await Promise.all(contatos.map((c) => atenderContato(c.store_slug, Number(c.contact_id)).catch((e) => console.error("[whatsapp] atendente", e))));
}

async function atenderContato(store: string, id: number) {
  const sql = (await ready())!;
  // depois de soltar a trava confere de novo: o que chegou nesse meio tempo não fica sem resposta
  for (let volta = 0; volta < 5; volta++) {
    const [c] = await sql<Contato[]>`
      update wa_contacts set atendente_trava = now() + interval '3 minutes'
      where id = ${id} and store_slug = ${store} and (atendente_trava is null or atendente_trava < now())
        and exists (select 1 from wa_messages m where m.contact_id = wa_contacts.id and m.atendente_pendente)
      returning wa_id, coalesce(saved_name, profile_name, '') as nome, coalesce(last_inbound_at > now() - interval '24 hours', false) as aberta,
        last_inbound_at + interval '24 hours' as fim_janela`;
    if (!c) return;
    try {
      await new Promise((r) => setTimeout(r, espera()));
      const lote = [...(await sql<Pendente[]>`
        select id, wamid, type, text from wa_messages where contact_id = ${id} and atendente_pendente order by at, id`)];
      try {
        await responder(store, c, lote);
      } finally {
        // falha do modelo já vira "chamar alguém" lá dentro; erro aqui não pode repetir para sempre
        await sql`update wa_messages set atendente_pendente = false where id in ${sql(lote.map((m) => m.id))}`;
      }
      await flushWhatsApp(20, store);
    } finally {
      await sql`update wa_contacts set atendente_trava = null where id = ${id}`;
    }
  }
}

async function responder(store: string, c: Contato, lote: Pendente[]) {
  if (!c.aberta || !lote.length || !temChave()) return;
  if (!atendenteDe((await getFlags(store)).atendente).config.ligado) return;
  const sql = (await ready())!;
  const [conta] = await sql`select 1 from wa_accounts where store_slug = ${store} and status <> 'desconectado'`;
  if (!conta) return;

  const textos = lote.filter((m) => TEXTOS.has(m.type) && m.text).map((m) => m.text!);
  const anexo = lote.find((m) => ANEXOS[m.type]);
  const contato = { waId: c.wa_id, nome: c.nome };
  let mensagens: string[];
  if (anexo) mensagens = (await passarParaPessoa(store, contato, ANEXOS[anexo.type], textos.join("\n"))).mensagens;
  else if (textos.length) {
    const historico = await historicoDaConversa(store, c.wa_id);
    mensagens = (await responderMensagem({ storeSlug: store, contato, historico, texto: textos.join("\n") })).mensagens;
  } else return; // só reação ou figurinha: nada a responder
  if (!mensagens.length) return;

  const chave = lote[lote.length - 1].wamid;
  const fim = new Date(Math.min(Date.now() + 3_600_000, c.fim_janela!.getTime()));
  const linhas = mensagens.map((text, i) => ({ store_slug: store, kind: "atendente", dedupe: `at:${chave}:${i}`, phone: c.wa_id, text, expires_at: fim }));
  await sql`insert into wa_outbox ${sql(linhas)} on conflict (store_slug, dedupe) do nothing`;
}

/** Alguém da loja respondeu (pelo Fornum ou pelo celular): o atendente para nesta conversa. */
export async function humanoRespondeu(store: string, waId: string, texto: string) {
  try {
    const sql = (await ready())!;
    await sql`update wa_outbox set status = 'cancelado', last_error = 'Uma pessoa da loja respondeu'
      where store_slug = ${store} and kind = 'atendente' and status = 'pendente' and phone = ${waId}`;
    // loja que nunca usou o atendente não ganha cópia das conversas no histórico dele
    if (!atendenteDe((await getFlags(store)).atendente).config.ligado && !(await temConversa(store, waId))) return;
    await pausarPorRespostaHumana(store, waId, texto);
  } catch (e) {
    console.error("[whatsapp] pausa do atendente", e);
  }
}

/** "Marcar como resolvida" no quadro. Devolve a mensagem de erro. */
export async function resolverPeloQuadro(store: string, contactId: number): Promise<string | null> {
  const sql = (await ready())!;
  const [c] = await sql<{ wa_id: string }[]>`select wa_id from wa_contacts where id = ${contactId} and store_slug = ${store}`;
  if (!c) return "Conversa não encontrada.";
  await resolverPorNumero(store, c.wa_id);
  return null;
}
