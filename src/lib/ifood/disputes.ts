// Negociação do iFood: o cliente pede cancelamento ou reembolso e a loja responde pelo quadro. Só no servidor.
// O iFood recomenda não automatizar a decisão: quem responde é sempre uma pessoa.

import { ready } from "@/lib/db";
import { ActionError } from "./actions";
import { answerDisputeApi, IfoodError } from "./client";
import type { Dispute, DisputeAnswer, DisputeOffer } from "./dispute-types";
import { date, list, num, obj, str } from "./map";

/** valores da negociação: texto em centavos, sem vírgula ("1399" = R$ 13,99) */
const centsText = (v: unknown) => Math.max(0, Math.round(num(obj(v).value) ?? 0));
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

type Parsed = Omit<Dispute, "code" | "customer">;
type OrderLine = { name?: string; externalCode?: string };

export function parseDispute(metadata: unknown, lines: OrderLine[] = []): Parsed | null {
  const m = obj(metadata);
  const id = str(m.disputeId, 80);
  if (!id) return null;
  const extra = obj(m.metadata);
  const offers = list(m.alternatives ?? m.disputeAlternatives).flatMap((a): DisputeOffer[] => {
    const meta = obj(a.metadata);
    const offer = str(a.id, 80);
    // a documentação escreve ADDITIONAL_TIME e, nos exemplos, ADDTIONAL_TIME
    const type = str(a.type, 40).toUpperCase().replace("ADDTIONAL", "ADDITIONAL");
    if (!offer) return [];
    if (type === "REFUND" || type === "BENEFIT") {
      const maxCents = centsText(meta.maxAmount);
      return maxCents > 0 ? [{ id: offer, type, maxCents }] : [];
    }
    const minutes = (Array.isArray(meta.allowedsAdditionalTimeInMinutes) ? meta.allowedsAdditionalTimeInMinutes : []).map(Number).filter((n) => n > 0);
    return type === "ADDITIONAL_TIME" && minutes.length ? [{ id: offer, type, minutes, reasons: texts(meta.allowedsAdditionalTimeReasons) }] : [];
  });
  const items = [...list(extra.items), ...list(extra.garnishItems)].map((i) => {
    const code = str(i.externalCode, 60);
    return {
      name: (code && lines.find((l) => l.externalCode === code)?.name) || "Item do pedido",
      qty: Math.max(1, Math.round(num(i.quantity) ?? 1)),
      cents: centsText(i.amount),
      reason: str(i.reason, 200),
    };
  });
  return {
    id,
    action: str(m.action, 40).toUpperCase(),
    message: str(m.message, 600),
    expiresAt: date(m.expiresAt)?.toISOString() ?? null,
    timeoutAction: str(m.timeoutAction, 40).toUpperCase(),
    // no atraso o iFood não aceita recusa (CANCELLATION_WHILE_NEGOTIATION_TIME_CANNOT_BE_REJECTED)
    canReject: str(m.handshakeType, 40).toUpperCase() !== "DELAY",
    acceptReasons: texts(extra.acceptCancellationReasons),
    items,
    photos: list(extra.evidences).filter((e) => str(e.url, 2000)).length,
    offers,
  };
}

/** Chegou um HSD. Devolve false se não deu para entender (o aviso manda para o Portal do Parceiro). */
export async function openDispute(store: string, code: string, metadata: unknown): Promise<boolean> {
  const d = parseDispute(metadata);
  if (!d) return false;
  const sql = (await ready())!;
  await sql`
    insert into ifood_disputes (id, store_slug, order_code, metadata, expires_at) values (${d.id}, ${store}, ${code}, ${sql.json(metadata as never)}, ${d.expiresAt})
    on conflict (id) do nothing`;
  return true;
}

/** Chegou um HSS. Devolve o recado para o pedido. */
export async function settleDispute(metadata: unknown): Promise<string> {
  const m = obj(metadata);
  const status = str(m.status, 40).toUpperCase();
  const sql = (await ready())!;
  const [d] = await sql<{ answer: DisputeAnswer | null; timeout: string | null }[]>`
    update ifood_disputes set status = ${status}, settled_at = now() where id = ${str(m.disputeId, 80)}
    returning answer, metadata->>'timeoutAction' as timeout`;
  const offered = d?.answer?.resposta === "propor";
  switch (status) {
    case "ALTERNATIVE_REPLIED": return "Proposta enviada ao cliente pelo iFood. Aguardando a resposta dele.";
    case "ACCEPTED": return offered ? "O cliente aceitou a proposta da loja." : "O pedido do cliente foi aceito na negociação do iFood.";
    case "REJECTED": return offered ? "O cliente não aceitou a proposta da loja." : "O pedido do cliente foi recusado na negociação do iFood.";
    case "EXPIRED": return d?.timeout === "ACCEPT_CANCELLATION" ? "A negociação venceu sem resposta. O iFood cancela o pedido." : "A negociação venceu sem resposta.";
    default: return "O iFood encerrou a negociação com o cliente.";
  }
}

interface Row { id: string; order_code: string; metadata: unknown; customer_name: string; items: OrderLine[] }

/** Negociações que ainda esperam a loja, inclusive de pedido já entregue (que não está mais no quadro). */
export async function openDisputes(store: string): Promise<Dispute[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<Row[]>`
    select d.id, d.order_code, d.metadata, o.customer_name, o.items from ifood_disputes d
    join orders o on o.store_slug = d.store_slug and o.code = d.order_code
    where d.store_slug = ${store} and d.answer is null and d.settled_at is null
      and coalesce(d.expires_at, d.created_at + interval '1 day') > now()
    order by d.expires_at nulls last`;
  return rows.flatMap((r) => {
    const d = parseDispute(r.metadata, Array.isArray(r.items) ? r.items : []);
    return d ? [{ ...d, code: r.order_code, customer: r.customer_name }] : [];
  });
}

/** Confere a resposta contra o que o iFood ofereceu e monta a chamada. */
function request(d: Parsed, a: DisputeAnswer): { path: string; body?: unknown } {
  const reason = str(a.motivo, 1000);
  if (a.resposta === "aceitar") {
    if (!d.acceptReasons.length) return { path: "accept" };
    if (!d.acceptReasons.includes(reason)) throw new ActionError("Escolha o motivo para aceitar.", 400);
    const detail = str(a.detalhe, 250);
    return { path: "accept", body: { reason, ...(detail ? { detailReason: detail } : {}) } };
  }
  if (a.resposta === "recusar") {
    if (!d.canReject) throw new ActionError("O iFood não permite recusar negociação de atraso. Aceite ou proponha mais tempo.", 400);
    if (!reason) throw new ActionError("Escreva o motivo da recusa. O cliente vai ver.", 400);
    if (reason.length > 250) throw new ActionError("O motivo pode ter até 250 caracteres.", 400);
    return { path: "reject", body: { reason } };
  }
  const offer = a.resposta === "propor" ? d.offers.find((o) => o.id === a.oferta) : undefined;
  if (a.resposta !== "propor" || !offer) throw new ActionError("Escolha uma das respostas que o iFood oferece.", 400);
  const path = `alternatives/${encodeURIComponent(offer.id)}`;
  if (offer.type === "ADDITIONAL_TIME") {
    if (!offer.minutes.includes(Number(a.minutos))) throw new ActionError("Escolha um dos tempos que o iFood oferece.", 400);
    if (offer.reasons.length && !offer.reasons.includes(reason)) throw new ActionError("Escolha o motivo do atraso.", 400);
    return { path, body: { type: offer.type, metadata: { additionalTimeInMinutes: Number(a.minutos), additionalTimeReason: reason } } };
  }
  const cents = Number(a.valorCents);
  if (!Number.isInteger(cents) || cents < 1 || cents > offer.maxCents) throw new ActionError("O valor precisa ser maior que zero e até o máximo que o iFood permite.", 400);
  return { path, body: { type: offer.type, metadata: { amount: { value: String(cents), currency: "BRL" } } } };
}

/** Responde ao iFood, uma vez só. O pedido muda quando o evento chega. */
export async function answerDispute(store: string, id: string, a: DisputeAnswer, by: string): Promise<void> {
  const sql = await ready();
  if (!sql) throw new ActionError("Sem banco de dados.", 503);
  const [row] = await sql<{ metadata: unknown; order_code: string }[]>`select metadata, order_code from ifood_disputes where id = ${id} and store_slug = ${store}`;
  const d = row && parseDispute(row.metadata);
  if (!d) throw new ActionError("Negociação não encontrada.", 404);
  const { path, body } = request(d, a);
  // reserva: dois aparelhos não respondem juntos; se o servidor cair no meio, libera em 1 minuto
  const mine = await sql`
    update ifood_disputes set claimed_until = now() + interval '1 minute'
    where id = ${id} and answer is null and settled_at is null and (claimed_until is null or claimed_until < now())
      and (expires_at is null or expires_at > now()) returning 1`;
  if (!mine.length) throw new ActionError("Essa negociação já foi respondida ou venceu.");
  const close = (answer: unknown) => sql`update ifood_disputes set answer = ${sql.json(answer as never)}, answered_by = ${by}, answered_at = now(), claimed_until = null where id = ${id}`;
  try {
    await answerDisputeApi(id, path, body);
  } catch (e) {
    // 422: já respondida (no Portal, ou por uma tentativa nossa que ficou sem retorno) ou encerrada
    if (e instanceof IfoodError && e.status === 422) {
      await close({ resposta: "fora" });
      throw new ActionError("O iFood informou que essa negociação já foi respondida ou encerrada.");
    }
    await sql`update ifood_disputes set claimed_until = null where id = ${id}`;
    throw e;
  }
  await close(a);
  await sql`update orders set external = external || ${sql.json({ notice: "Resposta enviada ao iFood. Aguardando a confirmação." } as never)}, updated_at = now() where store_slug = ${store} and code = ${row.order_code}`;
}

/** Endereço da foto que o cliente mandou. Só serve endereço do próprio iFood, porque a busca leva o token do app. */
export async function disputePhoto(store: string, id: string, n: number): Promise<string | null> {
  const sql = await ready();
  if (!sql) return null;
  const [row] = await sql<{ metadata: unknown }[]>`select metadata from ifood_disputes where id = ${id} and store_slug = ${store}`;
  const url = str(list(obj(obj(row?.metadata).metadata).evidences).filter((e) => str(e.url, 2000))[n]?.url, 2000);
  return url || null;
}
