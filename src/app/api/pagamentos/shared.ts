import { categoryShown } from "@/lib/hours";
import { getStoreBySlug } from "@/lib/data";
import { diningOf, getFlags } from "@/lib/data/flags";
import { distanceTo, GeoError, storeOrigin } from "@/lib/geo";
import { loadMenu } from "@/lib/data/menu";
import { checkWhen } from "@/lib/data/schedule";
import { checkDraft, freeCode, saveCustomer, type CheckedOrder } from "@/lib/data/orders";
import { optInText } from "@/lib/consent";
import { applyLoyalty, cartFacts } from "@/lib/data/loyalty";
import { MpError, mpCredentials, onlinePayOn, type OrderItem, type Payer } from "@/lib/payments/mercadopago";
import type { Store } from "@/lib/types";

export const fail = (status: number, erro: string) => Response.json({ erro }, { status });

/** Cadastro do cliente que veio da tela; só passa adiante o que for válido. */
export function readCustomer(raw: unknown): (Payer & { firstName: string; lastName: string; phone: string; marketingOptIn: boolean }) | null {
  const c = raw as { firstName?: unknown; lastName?: unknown; phone?: unknown; email?: unknown; marketingOptIn?: unknown } | null;
  if (!c || typeof c.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim()) || c.email.length > 128) return null;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const phone = typeof c.phone === "string" ? c.phone.replace(/\D/g, "") : "";
  const firstName = str(c.firstName, 60);
  const lastName = str(c.lastName, 60);
  if (firstName.length < 2 || lastName.length < 2 || phone.length < 10 || phone.length > 11) return null;
  return { email: c.email.trim().toLowerCase(), firstName, lastName, phone, marketingOptIn: c.marketingOptIn === true };
}

/**
 * Confere o rascunho do pedido, venha do cardápio ou do balcão: preço de cada item pelo
 * cardápio salvo, distância pelo Google Maps (a da tela é ignorada), taxa, total e horário.
 */
export async function checkIncoming(store: Store, pedido: unknown, staff = false): Promise<CheckedOrder | Response> {
  const [menu, flags] = await Promise.all([loadMenu(store.slug), getFlags(store.slug)]);
  const { delivery, address } = flags;
  // entrega: a distância é calculada aqui, pelo Google Maps; a que veio do celular é ignorada
  const draft = pedido as { type?: string; address?: unknown; distanceKm?: unknown } | null;
  // forma de atendimento desligada em Configurações: recusa, venha de onde vier
  const modes = diningOf(flags);
  if (draft?.type === "delivery" && !modes.delivery) return fail(409, "A loja não está fazendo entregas. Escolha retirar na loja.");
  if (draft?.type === "retirada" && !modes.pickup) return fail(409, "A loja não está aceitando retirada. Escolha a entrega.");
  if (draft && draft.type === "delivery") {
    if (typeof draft.address !== "string" || !draft.address.trim()) return fail(400, "Informe o endereço de entrega.");
    try {
      const origin = await storeOrigin(store.slug);
      if (!origin) return fail(409, "A entrega ainda não está disponível nesta loja. Escolha retirar na loja.");
      draft.distanceKm = (await distanceTo(store.slug, origin, draft.address, address ? `${address.city}, ${address.state}` : store.city)).km;
    } catch (e) {
      return fail(409, e instanceof GeoError ? e.message : "Não conseguimos calcular a distância agora. Tente de novo.");
    }
  }
  const order = checkDraft(pedido, menu, delivery);
  if (typeof order === "string") return fail(400, order);
  // código repetido (são curtos) não pode cair em cima de outro pedido
  order.code = await freeCode(store.slug, order.code, order.token);
  // loja fechada: só com agendamento, na abertura ou num horário com vaga
  const when = await checkWhen(store.slug, (pedido as { when?: unknown } | null)?.when, order.code, staff);
  if (typeof when === "string") return fail(409, when);
  order.scheduledFor = when.scheduledFor;
  // categoria escondida ou fora do período (ex.: almoço) não vende pelo cardápio; a equipe pode lançar
  if (!staff) {
    const at = order.scheduledFor?.getTime() ?? Date.now();
    const shown = new Set(menu.categories.filter((c) => categoryShown(c, at)).map((c) => c.id));
    for (const l of (pedido as { lines?: { pick?: { productId?: string } }[] }).lines ?? []) {
      const p = menu.products.find((x) => x.id === l.pick?.productId);
      if (p && !shown.has(p.categoryId)) return fail(409, `${p.name} não está disponível neste horário. Tire da sacola para continuar.`);
    }
  }
  return order;
}

export interface ReadOrder {
  store: Store;
  order: CheckedOrder;
  customer: NonNullable<ReturnType<typeof readCustomer>>;
  customerId: string;
  body: Record<string, unknown>;
}

/**
 * Lê o pedido da tela: loja, rascunho do pedido e cadastro do cliente.
 * O servidor refaz o preço de cada item pelo cardápio salvo, a taxa de entrega e o total.
 */
/** `method`: a forma de pagamento da rota (Pix ou cartão online); sem ela, a da tela (na entrega). */
export async function readOrder(req: Request, method?: "pix" | "credito"): Promise<ReadOrder | Response> {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.loja !== "string") return fail(400, "Pedido incompleto.");
  const store = await getStoreBySlug(body.loja);
  if (!store) return fail(404, "Loja não encontrada.");
  const order = await checkIncoming(store, body.pedido);
  if (order instanceof Response) return order;
  // IP e navegador do cliente: a API de Conversões usa para ligar a compra ao anúncio
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || undefined;
  const ua = req.headers.get("user-agent")?.slice(0, 500) || undefined;
  order.ads = { ...(order.ads ?? {}), ip: ip?.slice(0, 60), ua };
  const customer = readCustomer(body.cliente);
  if (!customer) return fail(400, "Faltam seus dados (nome, WhatsApp e e-mail).");
  const customerId = await saveCustomer(store.slug, customer, optInText(store.name));
  // cashback e prêmio da roleta: o servidor confere, reserva e refaz o total
  const menu = await loadMenu(store.slug);
  const refused = await applyLoyalty(store.slug, order, customer.phone, {
    ...cartFacts(body.pedido, menu),
    categoryNames: Object.fromEntries(menu.categories.map((c) => [c.id, c.name])),
    method: method ?? (body.metodo === "dinheiro" ? "dinheiro" : "maquininha"),
    onlinePay: onlinePayOn(store),
    useCashback: body.usarCashback === true,
  });
  if (refused) return fail(409, refused);
  return { store, order, customer, customerId, body };
}

/** Itens para o Mercado Pago: a sacola mais a taxa de entrega. */
export function mpItems(o: CheckedOrder): OrderItem[] {
  // com desconto, os itens não somam o total: vai uma linha só com o que será cobrado
  if (o.totalCents !== o.subtotalCents + o.feeCents) return [{ title: `Pedido ${o.code} com desconto`, qty: 1, unitCents: o.totalCents }];
  const items = o.lines.map((l) => ({ title: l.detail ? `${l.name} (${l.detail})` : l.name, qty: l.qty, unitCents: l.unitCents }));
  if (o.feeCents > 0) items.push({ title: "Taxa de entrega", qty: 1, unitCents: o.feeCents });
  return items;
}

export function token(store: Store) {
  return onlinePayOn(store) ? mpCredentials(store)!.accessToken : null;
}

export function mpFailure(e: unknown) {
  if (e instanceof MpError) {
    console.error("[mercadopago]", e.httpStatus, JSON.stringify(e.body));
    // 4xx do Mercado Pago na criação de cartão costuma ser recusa ou dado inválido
    if (e.httpStatus >= 400 && e.httpStatus < 500) return Response.json({ status: "recusado", detail: detailOf(e.body) }, { status: 200 });
  } else console.error("[mercadopago]", e);
  return fail(502, "O Mercado Pago não respondeu. Tente de novo em instantes.");
}

function detailOf(body: unknown): string {
  const b = body as { errors?: { code?: string; message?: string }[]; message?: string } | null;
  return b?.errors?.[0]?.code ?? b?.message ?? "recusado";
}
