"use client";

import { appName, art, appOf, type MarketApp } from "@/lib/delivery-apps/apps";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { renewText } from "@/lib/whatsapp/types";
import { IconAlert, IconCheck, IconInfo, IconPause, IconPlay, IconPlus, IconSearch } from "@/components/icons";
import { money, km } from "@/lib/money";
import { quote } from "@/lib/delivery";
import type { MenuDoc } from "@/lib/menu-price";
import { NewOrderDialog } from "./new-order";
import { WhatsButton, WhatsContext } from "@/components/whats-button";
import { announce, playHandoff, playVoice, playOrderAlert, preloadVoices, startOrderLoop, stopOrderLoop, unlockSound } from "@/lib/chime";
import { hhmm } from "@/lib/hours";
import type { StoreClock } from "@/lib/data/schedule";
import { detectAddress } from "@/lib/address-detect";
import { courierMessage, deliveryCode, routeUrl, waLink } from "@/lib/courier-message";
import { openOnDesktop, useDesktop } from "@/lib/desktop";
import { LiveChats, useInbox, type InboxState } from "./wa-live";
import { DeliveryCodeForm } from "@/components/delivery-code-form";
import { openChannel, type LojaMsg } from "@/lib/channel";
import { useDiningSettings } from "@/lib/store-settings";
import { clock, lateBy, orderPayment, realNow } from "@/lib/order-format";
import type { Dispute } from "@/lib/ifood/dispute-types";
import { Disputes } from "./disputes";
import { CancelIfoodDialog, FinishIfoodDialog, IfoodPickup } from "./ifood-parts";
import { AutoPrint, PrintComanda } from "./comanda";
import { claimPrint, readPrintPrefs, usePrintPrefs } from "./print-prefs";
import { PrintSettingsDialog } from "./print-settings";
import { AutoReady, setServerNow } from "./auto-ready";
import { scheduleText } from "@/lib/hours";
import type {
  Courier,
  Customer,
  DiningSettings,
  SavedAddress,
  DeliverySettings,
  DistanceBand,
  Order,
  OrderStatus,
  Product,
  Store,
  WaThread,
} from "@/lib/types";

/* ---------------- estado ---------------- */

interface State {
  orders: Order[];
  threads: WaThread[];
  now: number;
  auto: boolean;
  analiseOpen: boolean;
  filter: "todos" | "delivery" | "retirada" | "mesa";
  selOrder: string | null;
  selThread: string | null;
  finalized: Order[];
  finalizedBase: number;
  seq: number;
  paused: boolean;
  customers: Record<string, Customer>;
}

type Action =
  | { t: "tick" }
  | { t: "setNow"; now: number }
  | { t: "toggleAuto" }
  | { t: "analise"; open: boolean }
  | { t: "filter"; v: State["filter"] }
  | { t: "pickOrder"; id: string }
  | { t: "pickThread"; id: string }
  | { t: "accept"; id: string }
  | { t: "reject"; id: string }
  | { t: "advance"; id: string; courierId?: string }
  | { t: "arrive"; order: Order; thread?: WaThread }
  | { t: "send"; threadId: string; text: string }
  | { t: "pause" }
  | { t: "move"; id: string; to: OrderStatus; courierId?: string }
  | { t: "saveCustomer"; customer: Customer; threadId: string }
  | { t: "addAddress"; customerId: string; address: SavedAddress }
  | { t: "live"; order: LiveOrder }
  | { t: "dbStatus"; code: string; status: OrderStatus; courierId?: string | null }
  | { t: "gone"; code: string }
  | { t: "drop"; code: string }
  | { t: "ifoodSync"; order: LiveOrder }
  | { t: "ifoodClosed"; list: ClosedIfood[] };

type ClosedIfood = { code: string; app?: "99food" | null; status: "cancelado" | "finalizado"; reason: string | null; concluded: boolean };

/** Pedido do cardápio que veio do banco (GET /api/pedidos). */
type LiveOrder = Order & { customerPhone: string; createdAtIso: string };

const ORDER_RANK: Record<OrderStatus, number> = { analise: 0, preparo: 1, pronto: 2, entrega: 3, finalizado: 4, cancelado: 5 };
const PREV: Partial<Record<OrderStatus, OrderStatus>> = { preparo: "analise", pronto: "preparo", entrega: "pronto" };
const COL_LABEL: Record<OrderStatus, string> = { analise: "Em análise", preparo: "Em preparo", pronto: "Pronto", entrega: "Em entrega", finalizado: "Finalizados", cancelado: "Cancelados" };

const NEXT: Record<OrderStatus, OrderStatus> = {
  analise: "preparo",
  preparo: "pronto",
  pronto: "entrega",
  entrega: "finalizado",
  finalizado: "finalizado",
  cancelado: "cancelado",
};

function autoMsg(threads: WaThread[], customerId: string, text: string, time: string): WaThread[] {
  return threads.map((th) =>
    th.customerId === customerId ? { ...th, messages: [...th.messages, { from: "auto" as const, text, time }] } : th,
  );
}

function reducer(s: State, a: Action): State {
  const time = clock(s.now);
  switch (a.t) {
    case "tick":
      return { ...s, now: s.now + 1 };
    case "setNow":
      return s.now === a.now ? s : { ...s, now: a.now };
    case "toggleAuto": {
      // ligar o aceite automático aceita o que estava esperando
      if (!s.auto) {
        let threads = s.threads;
        const orders = s.orders.map((o) => {
          // pedido do iFood tem o próprio aceite automático, em Configurações
          if (o.status !== "analise" || o.ifood) return o;
          threads = autoMsg(threads, o.customerId, `Pedido ${o.code} confirmado e enviado para a cozinha.`, time);
          return { ...o, status: "preparo" as const };
        });
        return { ...s, auto: true, analiseOpen: false, orders, threads };
      }
      return { ...s, auto: false, analiseOpen: true };
    }
    case "analise":
      return { ...s, analiseOpen: a.open };
    case "filter":
      return { ...s, filter: a.v };
    case "pickOrder": {
      const o = s.orders.find((x) => x.id === a.id);
      const th = o && s.threads.find((t) => t.customerId === o.customerId);
      return { ...s, selOrder: a.id, selThread: th ? th.id : s.selThread };
    }
    case "pickThread": {
      const th = s.threads.find((t) => t.id === a.id);
      const o = th?.orderCode ? s.orders.find((x) => x.code === th.orderCode) : undefined;
      return {
        ...s,
        selThread: a.id,
        selOrder: o ? o.id : s.selOrder,
        threads: s.threads.map((t) => (t.id === a.id ? { ...t, unread: 0 } : t)),
      };
    }
    case "accept": {
      const o = s.orders.find((x) => x.id === a.id)!;
      return {
        ...s,
        orders: s.orders.map((x) => (x.id === a.id ? { ...x, status: "preparo" } : x)),
        threads: autoMsg(s.threads, o.customerId, `Pedido ${o.code} confirmado e enviado para a cozinha.`, time),
      };
    }
    case "reject": {
      const o = s.orders.find((x) => x.id === a.id)!;
      return {
        ...s,
        orders: s.orders.filter((x) => x.id !== a.id),
        threads: autoMsg(s.threads, o.customerId, `Pedido ${o.code} não pôde ser aceito. Se foi pago online, o estorno é automático.`, time),
      };
    }
    case "advance": {
      const o = s.orders.find((x) => x.id === a.id);
      if (!o) return s;
      let to = NEXT[o.status];
      if (o.status === "pronto" && o.type !== "delivery") to = "finalizado";
      if (to === "finalizado") {
        return {
          ...s,
          orders: s.orders.filter((x) => x.id !== a.id),
          finalized: [{ ...o, status: "finalizado" }, ...s.finalized],
          threads: o.type === "mesa" ? s.threads : autoMsg(s.threads, o.customerId, o.type === "retirada" ? `Pedido ${o.code} retirado. Obrigado!` : `Pedido ${o.code} entregue. Bom apetite!`, time),
          selOrder: s.selOrder === a.id ? null : s.selOrder,
        };
      }
      const msg =
        to === "pronto"
          ? o.type === "retirada"
            ? `Pedido ${o.code} pronto para retirar na loja.`
            : null
          : to === "entrega"
            ? `Pedido ${o.code} saiu para entrega.`
            : null;
      return {
        ...s,
        orders: s.orders.map((x) =>
          x.id === a.id
            ? { ...x, status: to, courierId: a.courierId ?? x.courierId, customerNotified: to === "pronto" && x.type === "retirada" ? true : x.customerNotified }
            : x,
        ),
        threads: msg ? autoMsg(s.threads, o.customerId, msg, time) : s.threads,
      };
    }
    case "arrive": {
      const order = { ...a.order, status: (s.auto || a.order.type === "mesa" ? "preparo" : "analise") as OrderStatus };
      if (order.type === "mesa") return { ...s, orders: [...s.orders, order], seq: s.seq + 1 };
      let threads = s.threads;
      if (a.thread && !threads.some((t) => t.id === a.thread!.id)) threads = [a.thread, ...threads];
      threads = threads.map((t) =>
        t.customerId === order.customerId
          ? {
              ...t,
              orderCode: order.code,
              unread: t.unread + 1,
              messages: [
                ...t.messages,
                { from: "in" as const, text: "Oi! Acabei de fazer um pedido pelo link.", time },
                ...(s.auto ? [{ from: "auto" as const, text: `Pedido ${order.code} confirmado e enviado para a cozinha.`, time }] : []),
              ],
            }
          : t,
      );
      // conversa com mensagem nova sobe para o topo
      threads = [...threads.filter((t) => t.customerId === order.customerId), ...threads.filter((t) => t.customerId !== order.customerId)];
      const customers = { ...s.customers };
      const known = customers[order.customerId];
      const addr: SavedAddress[] = order.address && order.distanceKm !== null ? [{ text: order.address, km: order.distanceKm, source: "cardapio" }] : [];
      if (!known) {
        const th = threads.find((t) => t.customerId === order.customerId);
        customers[order.customerId] = {
          id: order.customerId, name: order.customerName, phone: th?.phone ?? "", orders: 1, lastOrder: "26/12",
          avgTicketCents: order.totalCents, totalCents: order.totalCents, segment: "primeiro", addresses: addr, registered: true, marketingOptIn: false,
        };
      } else if (addr.length && !known.addresses.some((x) => x.text === addr[0].text)) {
        customers[order.customerId] = { ...known, addresses: [...known.addresses, ...addr] };
      }
      return { ...s, orders: [...s.orders, order], threads, customers, seq: s.seq + 1 };
    }
    case "send":
      return {
        ...s,
        threads: s.threads.map((t) =>
          t.id === a.threadId ? { ...t, messages: [...t.messages, { from: "out", text: a.text, time }] } : t,
        ),
      };
    case "pause":
      return { ...s, paused: !s.paused };
    case "move": {
      // arrastar no kanban, para frente ou para trás
      const o = s.orders.find((x) => x.id === a.id);
      if (!o || o.status === a.to) return s;
      if (a.to === "finalizado") return reducer({ ...s, orders: s.orders.map((x) => (x.id === a.id ? { ...x, status: "pronto" } : x)) }, { t: "advance", id: a.id });
      const rank = ORDER_RANK;
      const forward = rank[a.to] > rank[o.status];
      let threads = s.threads;
      if (o.type !== "mesa" && forward) {
        if (o.status === "analise") threads = autoMsg(threads, o.customerId, `Pedido ${o.code} confirmado e enviado para a cozinha.`, time);
        if (a.to === "pronto" && o.type === "retirada") threads = autoMsg(threads, o.customerId, `Pedido ${o.code} pronto para retirar na loja.`, time);
        if (a.to === "entrega") threads = autoMsg(threads, o.customerId, `Pedido ${o.code} saiu para entrega.`, time);
      }
      return {
        ...s,
        threads,
        orders: s.orders.map((x) =>
          x.id === a.id
            ? { ...x, status: a.to, courierId: a.to === "entrega" ? a.courierId ?? x.courierId : rank[a.to] < rank.entrega ? null : x.courierId }
            : x,
        ),
      };
    }
    case "gone": {
      // finalizado ou cancelado fora deste computador (link do motoboy, outro aparelho)
      const o = s.orders.find((x) => x.code === a.code && x.id.startsWith("db_"));
      if (!o) return s;
      return { ...s, orders: s.orders.filter((x) => x !== o), finalized: [{ ...o, status: "finalizado" }, ...s.finalized], selOrder: s.selOrder === o.id ? null : s.selOrder };
    }
    case "drop":
      return { ...s, orders: s.orders.filter((o) => o.code !== a.code), selOrder: s.orders.find((o) => o.id === s.selOrder)?.code === a.code ? null : s.selOrder };
    case "ifoodSync":
      // o estado oficial é o do iFood, gravado no banco: o cartão só copia
      return { ...s, orders: s.orders.map((o) => (o.code === a.order.code && o.ifood ? { ...o, ...a.order, createdAt: o.createdAt } : o)) };
    case "ifoodClosed": {
      // evento que chegou depois de o pedido estar em Finalizados: CON marca, CAN tira de lá
      let changed = false;
      const finalized = s.finalized.flatMap((o) => {
        const c = o.ifood && a.list.find((x) => x.code === o.code);
        if (!c) return [o];
        if (c.status === "cancelado") {
          changed = true;
          return [];
        }
        if (!c.concluded || o.ifood!.concluded) return [o];
        changed = true;
        return [{ ...o, ifood: { ...o.ifood!, concluded: true } }];
      });
      return changed ? { ...s, finalized } : s;
    }
    case "dbStatus":
      // a cozinha marcou pronto (ou desfez) em outro aparelho
      return { ...s, orders: s.orders.map((o) => (o.code === a.code && o.id.startsWith("db_") ? { ...o, status: a.status, courierId: a.courierId ?? o.courierId } : o)) };
    case "live": {
      // pedido feito no cardápio: entra com o status do banco (ou vai direto para o preparo com o aceite automático)
      const o = a.order;
      const age = Math.max(0, Math.round((Date.now() - Date.parse(o.scheduledFor ?? o.createdAtIso)) / 60000));
      const status: OrderStatus = o.status === "analise" && s.auto && !o.ifood ? "preparo" : o.status;
      const { customerPhone, createdAtIso, ...rest } = o;
      const order = { ...rest, print: { phone: customerPhone, createdAtIso } }; // só para a comanda impressa
      const customers = s.customers[o.customerId]
        ? s.customers
        : {
            ...s.customers,
            [o.customerId]: {
              id: o.customerId, name: o.customerName, phone: customerPhone, orders: 1, lastOrder: null, avgTicketCents: o.totalCents,
              totalCents: o.totalCents, segment: "primeiro" as const, addresses: o.address && o.distanceKm !== null ? [{ text: o.address, km: o.distanceKm, source: "cardapio" as const }] : [],
              registered: true, marketingOptIn: false,
            },
          };
      return { ...s, orders: [...s.orders, { ...order, ...(o.ifood ? { customerPhone } : {}), status, createdAt: s.now - age }], customers, seq: s.seq + 1 };
    }
    case "saveCustomer":
      return {
        ...s,
        customers: { ...s.customers, [a.customer.id]: { ...a.customer, registered: true } },
        threads: s.threads.map((t) =>
          t.id === a.threadId && t.kind === "novo_contato" ? { ...t, kindLabel: "Cadastrado, ainda sem pedido" } : t,
        ),
      };
    case "addAddress": {
      const c = s.customers[a.customerId];
      if (!c || c.addresses.some((x) => x.text.toLowerCase() === a.address.text.toLowerCase())) return s;
      return { ...s, customers: { ...s.customers, [a.customerId]: { ...c, addresses: [...c.addresses, a.address] } } };
    }
  }
}

/* ---------------- simulação ---------------- */

const SIM_PEOPLE = [
  { id: "sim-helena", name: "Helena", phone: "(51) 98411-2087" },
  { id: "sim-otavio", name: "Otávio", phone: "(51) 99702-5530" },
  { id: "sim-bianca", name: "Bianca", phone: "(51) 98163-9914" },
  { id: "sim-diego", name: "Diego", phone: "(51) 99258-0461" },
  { id: "sim-renata", name: "Renata", phone: "(51) 98837-3375" },
  { id: "sim-gustavo", name: "Gustavo", phone: "(51) 99490-6128" },
  { id: "juliana", name: "Juliana", phone: "" },
  { id: "marcos", name: "Marcos", phone: "" },
];

const SIM_STREETS = ["Rua Exemplo", "Rua das Acácias", "Rua do Moinho", "Avenida dos Ipês", "Rua da Olaria", "Rua das Palmeiras"];

function rnd<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeOrder(s: State, products: Product[], bands: DistanceBand[], settings: DeliverySettings) {
  const person = rnd(SIM_PEOPLE);
  const pizzas = products.filter((p) => p.isPizza && p.available && p.categoryId !== "doces");
  const drinks = products.filter((p) => !p.isPizza);
  const items = [{ qty: Math.random() < 0.4 ? 2 : 1, ...pick(rnd(pizzas)) }];
  if (Math.random() < 0.5) items.push({ qty: 1, ...pick(rnd(drinks)) });
  const subtotal = items.reduce((t, i) => t + i.qty * i.unitCents, 0);
  const isDelivery = Math.random() < 0.75;
  const dist = Math.round((0.6 + Math.random() * 7.2) * 10) / 10;
  const q = isDelivery ? quote(bands, settings, dist, subtotal) : null;
  const okQ = q && q.ok ? q : null;
  const methods = ["pix", "pix", "pix", "credito", "maquininha", "dinheiro"] as const;
  const m = rnd([...methods]);
  const online = m === "pix" || m === "credito";
  const code = `F-${5014 + s.seq}`;
  const order: Order = {
    id: `o${5014 + s.seq}`,
    code,
    status: "analise",
    type: okQ ? "delivery" : "retirada",
    customerId: person.id,
    customerName: person.name,
    address: okQ ? `${rnd(SIM_STREETS)}, ${100 + Math.floor(Math.random() * 3900)}` : null,
    items,
    distanceKm: okQ ? dist : null,
    deliveryFeeCents: okQ ? okQ.feeCents : 0,
    courierPayoutCents: okQ ? okQ.payoutCents : 0,
    courierId: null,
    totalCents: subtotal + (okQ ? okQ.feeCents : 0),
    payment: online
      ? { method: m, channel: "online", status: "aprovado" }
      : m === "maquininha"
        ? { method: m, channel: "na_entrega", status: "na_entrega", cardOnDelivery: Math.random() < 0.5 ? "credito" : "debito" }
        : { method: m, channel: "na_entrega", status: "na_entrega", changeForCents: Math.random() < 0.5 ? 10000 : undefined },
    createdAt: s.now,
    promisedMin: okQ ? okQ.band.etaMin : 30,
  };
  const exists = s.threads.some((t) => t.customerId === person.id);
  const thread: WaThread | undefined = exists
    ? undefined
    : {
        id: `w_${person.id}`,
        customerId: person.id,
        name: person.name,
        phone: person.phone,
        kind: "cliente",
        kindLabel: "Primeiro pedido",
        info: "Primeiro pedido pelo cardápio do Fornum.",
        orderCode: code,
        unread: 0,
        messages: [],
      };
  return { order, thread };
}

function pick(p: Product) {
  return { name: p.name, unitCents: p.promoPriceCents ?? p.priceCents, ...(p.categoryId === "bebidas" ? { drink: true } : {}) };
}

/* ---------------- componente ---------------- */

export interface BoardProps {
  initial: {
    orders: Order[];
    threads: WaThread[];
    couriers: Courier[];
    customers: Customer[];
    nowMin: number;
    finalizedToday: number;
    /** pedidos de exemplo ligados; desligado, o relógio é o real e só entra pedido real */
    demo: boolean;
  };
  products: Product[];
  /** cardápio salvo inteiro, para o pedido por telefone ou balcão */
  menu: MenuDoc;
  bands: DistanceBand[];
  settings: DeliverySettings;
  whatsapp: string;
  /** API oficial do WhatsApp: ligada no servidor e loja conectada */
  wa: { enabled: boolean; connected: boolean };
  store: Store;
  dining: DiningSettings;
  /** a loja como o cliente vê agora (horário salvo, aberta ou pausada pelo quadro) */
  clock: StoreClock;
  /** endereço público da loja, para o atalho de impressão (vazio sem domínio) */
  storeUrl: string;
}

export function Board({ initial, products, menu, bands, settings, whatsapp, wa, store, dining, clock: initialClock, storeUrl }: BoardProps) {
  // impressão automática: códigos a imprimir assim que saírem de Em análise, e a fila
  const toPrint = useRef<Set<string>>(new Set());
  const [printQueue, setPrintQueue] = useState<Order[]>([]);
  const printNext = useCallback(() => setPrintQueue((q) => q.slice(1)), []);
  const printPrefs = usePrintPrefs();
  const [printOpen, setPrintOpen] = useState(false);
  const params = useSearchParams();
  // vindo de Clientes: ?conversa=id já abre a conversa no painel
  const asked = Number(params.get("conversa")) || null;
  const inbox = useInbox(wa.enabled, wa.connected, asked);
  const [panelView, setPanelView] = useState<WebView>(asked ? "conversas" : null);
  const [newOpen, setNewOpen] = useState(false);
  // o "Novo pedido" fica guardado enquanto o atendente lê a conversa
  const [newHidden, setNewHidden] = useState(false);
  const diningNow = useDiningSettings(dining);
  const estado = params.get("estado");
  const [s, rawDispatch] = useReducer(reducer, undefined, () => ({
    orders: estado === "vazio" ? [] : initial.orders,
    threads: initial.threads,
    now: initial.nowMin,
    auto: false,
    analiseOpen: true,
    filter: "todos" as State["filter"],
    selOrder: estado === "vazio" ? null : "o5012",
    selThread: "w_juliana",
    finalized: [],
    finalizedBase: estado === "vazio" ? 0 : initial.finalizedToday,
    seq: 0,
    paused: false,
    customers: Object.fromEntries(initial.customers.map((c) => [c.id, c])),
  }));
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [finishFor, setFinishFor] = useState<Order | null>(null);
  const [canceled, setCanceled] = useState<{ code: string; app?: "99food" | null; reason: string | null }[]>([]);
  // negociações do iFood esperando a loja, inclusive de pedido que já saiu do quadro
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const disputesSeen = useRef(new Set<string>());
  const [sim, setSim] = useState(false);
  const [waOpen, setWaOpen] = useState(true);
  const [waDown, setWaDown] = useState(estado === "erro");
  // fase atual: WhatsApp Web ao lado (o número segue no Brendi). "api" mostra como fica com a API oficial no Fornum.
  const [waMode, setWaMode] = useState<"web" | "api">(params.get("whatsapp") === "api" ? "api" : "web");
  const [toast, setToast] = useState<string | null>(null);
  // sinal sonoro: ligado por padrão, lembrado neste computador
  const soundOn = useSyncExternalStore(subscribeSound, readSound, () => true);
  const setSoundOn = writeSound;
  const [soundOk, setSoundOk] = useState(false);
  const soundOnRef = useRef(true);
  const ownCodes = useRef<Set<string>>(new Set());
  useEffect(() => {
    preloadVoices();
    const unlock = () => void unlockSound().then(setSoundOk);
    // no "click", nunca no "pointerdown": destravar some com o aviso e sobe o quadro; entre apertar e soltar, o botão fugiria do cursor
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock);
    return () => { window.removeEventListener("click", unlock, true); window.removeEventListener("keydown", unlock); };
  }, []);
  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);
  // pedido novo: com aceite automático, um aviso só; sem ele, o alarme em repetição fica por conta da fila Em análise
  const ring = () => { if (soundOnRef.current && stateRef.current.auto) void playOrderAlert(); };
  // conversa que passou a precisar de uma pessoa: aviso curto, com a mesma chave de som (não é o alarme de pedido)
  const needsKey = inbox.needs?.join(",");
  const needsSeen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (needsKey === undefined) return;
    const ids = needsKey ? needsKey.split(",") : [];
    const before = needsSeen.current;
    needsSeen.current = new Set(ids);
    if (before && soundOnRef.current && ids.some((id) => !before.has(id))) playHandoff();
  }, [needsKey]);
  // mensagem nova de cliente no WhatsApp: recado de voz, com a mesma chave de som (não toca no primeiro carregamento)
  const unreadKey = inbox.contacts?.map((c) => `${c.id}:${c.unread}`).join(",");
  const unreadSeen = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (unreadKey === undefined) return;
    const now = new Map(unreadKey ? unreadKey.split(",").map((p) => { const [id, n] = p.split(":"); return [id, Number(n)] as [string, number]; }) : []);
    const before = unreadSeen.current;
    unreadSeen.current = now;
    if (before && soundOnRef.current && inbox.connected && [...now].some(([id, n]) => n > (before.get(id) ?? 0))) void playVoice("whatsapp-chegou");
  }, [unreadKey, inbox.connected]);
  const say = (v: "loja-aberta" | "loja-fechada") => { if (soundOnRef.current) void announce(v); };
  const [finalOpen, setFinalOpen] = useState(false);
  const [sent, setSent] = useState<{ orderId: string; courierId: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<OrderStatus | null>(null);
  const [pickCourierFor, setPickCourierFor] = useState<string | null>(null);
  const stateRef = useRef(s);
  useEffect(() => {
    stateRef.current = s;
  }, [s]);

  // ---------- iFood: nada muda só na tela; a ação vai para o servidor e o quadro segue o banco ----------
  const pullNow = useRef<() => void>(() => {});
  const ifoodBusy = useRef(new Set<string>());
  const ifoodAct = async (o: Order, acao: "aceitar" | "pronto" | "despachar" | "entregue" | "finalizar" | "aceitarCancelamento" | "recusarCancelamento", motoboy?: string) => {
    if (ifoodBusy.current.has(o.code)) return;
    ifoodBusy.current.add(o.code);
    try {
      const res = await fetch(`/api/pedidos/${appOf(o.ifood)}/${encodeURIComponent(o.code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: store.slug, acao, motoboy }) });
      if (!res.ok) return setToast(((await res.json().catch(() => ({}))) as { erro?: string }).erro ?? `Não foi possível gravar ${o.code}.`);
      const { naoAvisado } = (await res.json().catch(() => ({}))) as { naoAvisado?: boolean };
      if (acao === "aceitar") toPrint.current.add(o.code);
      setToast(naoAvisado ? `${o.code} pronto, mas ${art(o.ifood).o} ${appName(o.ifood)} não foi avisado. O Fornum vai tentar de novo.` : acao === "entregue" ? `${o.code} finalizado.` : acao === "finalizar" ? `${o.code} finalizado só no Fornum.` : o.ifood?.app ? `${o.code}: a ${appName(o.ifood)} foi avisada.` : `${o.code}: enviado ao iFood, aguardando a confirmação.`);
      if (acao === "despachar" && motoboy) setSent({ orderId: o.id, courierId: motoboy });
      pullNow.current();
    } catch {
      setToast("Sem conexão. Tente de novo.");
    } finally {
      ifoodBusy.current.delete(o.code);
    }
  };
  // o que mudaria a coluna de um pedido do iFood vira pedido ao iFood
  const dispatch = (a: Action) => {
    if (a.t === "accept" || a.t === "reject" || a.t === "advance" || a.t === "move") {
      const o = stateRef.current.orders.find((x) => x.id === a.id);
      if (o?.ifood) {
        if (a.t === "reject") return setCancelFor(o.code);
        if (a.t === "accept") return void ifoodAct(o, "aceitar");
        const to = a.t === "move" ? a.to : o.status === "pronto" ? (o.type === "delivery" ? "entrega" : "finalizado") : NEXT[o.status];
        const courier = a.courierId;
        if (o.status === "analise" && to === "preparo") return void ifoodAct(o, "aceitar");
        if (ORDER_RANK[to] < ORDER_RANK[o.status]) return setToast(`${o.code} é ${art(o.ifood).do} ${appName(o.ifood)}: não volta de etapa.`);
        if (to === "pronto") return void ifoodAct(o, "pronto");
        if (to === "entrega") {
          if (o.ifood.deliveredBy !== "MERCHANT") return setToast(`${o.code}: quem leva é o entregador ${art(o.ifood).do} ${appName(o.ifood)}.`);
          return void ifoodAct(o, "despachar", courier);
        }
        if (to === "finalizado") return void ifoodAct(o, "entregue");
        return setToast(`${o.code}: aceite o pedido primeiro.`);
      }
    }
    // o que sair de Em análise é impresso aqui (o aceite em outro aparelho é visto na busca do banco)
    const st = stateRef.current;
    if (a.t === "accept" || (a.t === "move" && a.to !== "cancelado")) {
      const o = st.orders.find((x) => x.id === a.id);
      if (o?.status === "analise") toPrint.current.add(o.code);
    } else if (a.t === "toggleAuto" && !st.auto) {
      for (const o of st.orders) if (o.status === "analise" && !o.ifood) toPrint.current.add(o.code);
    } else if (a.t === "arrive" && (st.auto || a.order.type === "mesa")) toPrint.current.add(a.order.code);
    rawDispatch(a);
  };

  useEffect(() => {
    const ready = [...s.orders, ...s.finalized].filter((o) => o.status !== "analise" && toPrint.current.has(o.code));
    if (!ready.length) return;
    for (const o of ready) toPrint.current.delete(o.code);
    if (!readPrintPrefs().auto) return;
    const fresh = ready.filter((o) => claimPrint(store.slug, o.code));
    if (fresh.length) setPrintQueue((q) => [...q, ...fresh]);
  }, [s.orders, s.finalized, store.slug]);

  // relógio: 1 min real por minuto; na simulação, 1 min a cada 1,5 s
  // sem exemplo, vale o relógio de Brasília
  const realClock = !initial.demo && !sim;
  useEffect(() => {
    if (realClock) {
      const sync = () => dispatch({ t: "setNow", now: realNow() });
      sync();
      const id = window.setInterval(sync, 20000);
      return () => window.clearInterval(id);
    }
    const id = window.setInterval(() => dispatch({ t: "tick" }), sim ? 1500 : 60000);
    return () => window.clearInterval(id);
  }, [sim, realClock]);

  // simulação do turno: chegam pedidos e a cozinha anda sozinha
  useEffect(() => {
    if (!sim) return;
    const id = window.setInterval(() => {
      const st = stateRef.current;
      if (storeRef.current.open && Math.random() < 0.45) {
        const { order, thread } = makeOrder(st, products, bands, settings);
        dispatch({ t: "arrive", order, thread });
        ring();
        setToast(`Novo pedido ${order.code}, ${order.customerName}, ${money(order.totalCents)}`);
      }
      for (const o of st.orders) {
        if (o.ifood) continue;
        const age = st.now - o.createdAt;
        if (o.status === "preparo" && age > 14 && Math.random() < 0.35) dispatch({ t: "advance", id: o.id });
        else if (o.status === "pronto" && Math.random() < 0.4)
          dispatch({ t: "advance", id: o.id, courierId: o.type === "delivery" ? rnd(couriersFor(o).length ? couriersFor(o) : initial.couriers).id : undefined });
        else if (o.status === "entrega" && age > 25 && Math.random() < 0.3) dispatch({ t: "advance", id: o.id });
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [sim, products, bands, settings, initial.couriers]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // cozinha (KDS) em outra aba: recebe a lista e manda "pronto"
  const chanRef = useRef<ReturnType<typeof openChannel> | null>(null);
  useEffect(() => {
    const ch = openChannel((m: LojaMsg) => {
      const st = stateRef.current;
      if (m.kind === "hello") ch.post({ kind: "snapshot", orders: st.orders, now: st.now });
      if (m.kind === "bump") {
        const o = st.orders.find((x) => x.id === m.id);
        if (o && o.status === "preparo" && !o.ifood) {
          dispatch({ t: "advance", id: m.id });
          setToast(`Cozinha: ${o.code} pronto.`);
        }
      }
      if (m.kind === "recall") dispatch({ t: "move", id: m.id, to: "preparo" });
    });
    chanRef.current = ch;
    return () => ch.close();
  }, []);
  useEffect(() => {
    chanRef.current?.post({ kind: "snapshot", orders: s.orders, now: s.now });
  }, [s.orders, s.now]);

  // pedidos do cardápio: busca no banco a cada 4 s (com o Supabase Realtime, vira aviso na hora)
  const seenRef = useRef<Set<string>>(new Set(initial.orders.map((o) => o.code)));
  const [liveOn, setLiveOn] = useState<boolean | null>(null);
  const ifoodSeen = useRef<Map<string, string>>(new Map());
  // o que já estava na primeira busca é pedido antigo: não imprime sozinho
  const firstPullDone = useRef(false);
  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch(`/api/pedidos?loja=${store.slug}`, { cache: "no-store" });
        if (res.status === 503 || res.status === 401) return setLiveOn(false);
        if (!res.ok) return;
        setLiveOn(true);
        const { orders, ifoodFechados = [], negociacoes = [], agora } = (await res.json()) as { orders: LiveOrder[]; ifoodFechados?: ClosedIfood[]; negociacoes?: Dispute[]; agora?: string };
        setServerNow(agora);
        if (stop) return;
        setDisputes(negociacoes);
        if (negociacoes.some((d) => !disputesSeen.current.has(d.id)) && soundOnRef.current) playHandoff();
        disputesSeen.current = new Set(negociacoes.map((d) => d.id));
        // no quadro e fora da lista do banco: finalizado (link do motoboy) ou cancelado em outro aparelho
        const inDb = new Set(orders.map((o) => o.code));
        for (const local of stateRef.current.orders) {
          const recent = Date.now() - (patchedAt.current.get(local.code) ?? 0) < 8000;
          if (local.ifood) {
            if (inDb.has(local.code) || stop) continue;
            const closed = ifoodFechados.find((c) => c.code === local.code);
            if (closed?.status === "cancelado") {
              dispatch({ t: "drop", code: local.code });
              setCanceled((l) => [...l.filter((c) => c.code !== local.code), { code: local.code, reason: closed.reason, app: closed.app }]);
            } else {
              dispatch({ t: "gone", code: local.code });
              setToast(closed?.concluded ? `${local.code} concluído ${art(local.ifood).no} ${appName(local.ifood)}.` : `${local.code} finalizado.`);
            }
            continue;
          }
          if (local.id.startsWith("db_") && !inDb.has(local.code) && !recent) {
            externallyDone.current.add(local.code);
            lastStatus.current.set(local.code, "finalizado");
            dispatch({ t: "gone", code: local.code });
            setToast(local.type === "delivery" && local.courierId ? `${local.code} finalizado pelo motoboy.` : `${local.code} saiu do quadro em outro aparelho.`);
          }
        }
        for (const done of stateRef.current.finalized) {
          const c = done.ifood && ifoodFechados.find((x) => x.code === done.code);
          if (c?.status === "cancelado") setCanceled((l) => [...l.filter((x) => x.code !== c.code), { code: c.code, reason: c.reason, app: c.app }]);
        }
        dispatch({ t: "ifoodClosed", list: ifoodFechados });
        for (const o of orders) {
          if (stop) break;
          // estava em análise neste quadro e foi aceito em outro aparelho (celular do gerente): o caixa imprime
          if (o.status !== "analise" && stateRef.current.orders.some((x) => x.code === o.code && x.status === "analise")) toPrint.current.add(o.code);
          if (o.ifood) {
            const json = JSON.stringify(o);
            const known = seenRef.current.has(o.code);
            if (known && ifoodSeen.current.get(o.code) !== json) dispatch({ t: "ifoodSync", order: o });
            ifoodSeen.current.set(o.code, json);
            if (known) continue;
          }
          if (seenRef.current.has(o.code)) {
            const local = stateRef.current.orders.find((x) => x.code === o.code);
            const recent = Date.now() - (patchedAt.current.get(o.code) ?? 0) < 8000;
            // mudou em outro aparelho (cozinha, outro computador da loja): o quadro segue o banco
            if (local && (local.status !== o.status || (o.status === "entrega" && local.courierId !== o.courierId)) && !recent) {
              lastStatus.current.set(o.code, o.status === "entrega" ? `entrega|${o.courierId ?? ""}` : o.status);
              dispatch({ t: "dbStatus", code: o.code, status: o.status, courierId: o.courierId });
            }
            continue;
          }
          seenRef.current.add(o.code);
          // chegou com o quadro aberto: imprime se já veio aceito; iFood/99Food, quando for aceito (o aceite automático é no servidor)
          if (firstPullDone.current && (o.status !== "analise" || o.ifood || stateRef.current.auto)) toPrint.current.add(o.code);
          dispatch({ t: "live", order: o });
          if (o.ifood && (o.status !== "analise" || o.ifood.waiting)) {
            // já aceito sozinho pelo iFood: um aviso só (e só para o que acabou de chegar)
            if (soundOnRef.current && Date.now() - Date.parse(o.createdAtIso) < 120_000) void playOrderAlert();
          } else if (!ownCodes.current.has(o.code) && o.origin !== "balcao" && o.origin !== "telefone" && o.origin !== "mesa") ring();
          setToast(`Novo pedido ${o.code}, ${o.customerName}, ${money(o.totalCents)}`);
        }
        if (!stop) firstPullDone.current = true;
      } catch {
        /* sem rede: tenta de novo */
      }
    };
    pullNow.current = () => void pull();
    void pull();
    const id = window.setInterval(pull, 4000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [store.slug]);

  // grava no banco cada mudança de coluna dos pedidos do cardápio
  const lastStatus = useRef<Map<string, string>>(new Map());
  const patchedAt = useRef<Map<string, number>>(new Map());
  const externallyDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    // chave: status e, em entrega, o motoboy (trocar de motoboy também grava)
    const now = new Map<string, string>();
    for (const o of s.orders) if (o.id.startsWith("db_") && !o.ifood) now.set(o.code, o.status === "entrega" ? `entrega|${o.courierId ?? ""}` : o.status);
    for (const o of s.finalized) if (o.id.startsWith("db_") && !o.ifood) now.set(o.code, "finalizado");
    const send = (code: string, key: string) => {
      patchedAt.current.set(code, Date.now());
      const [status, motoboy] = key.split("|") as [OrderStatus, string?];
      // finalizado pelo link do motoboy: o banco já sabe
      if (externallyDone.current.has(code)) return;
      return fetch(`/api/pedidos/${encodeURIComponent(code)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: store.slug, status, motoboy: motoboy || null }) })
        .then(async (r) => {
          if (!r.ok) setToast(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? `Não foi possível gravar ${code}.`);
        })
        .catch(() => undefined);
    };
    for (const [code, st] of now) if (lastStatus.current.get(code) !== st) void send(code, st);
    // saiu do quadro sem finalizar = recusado pela loja
    for (const code of lastStatus.current.keys()) if (!now.has(code)) void send(code, "cancelado");
    lastStatus.current = now;
  }, [s.orders, s.finalized, store.slug]);

  const visible = s.orders.filter((o) => s.filter === "todos" || o.type === s.filter);
  const by = (st: OrderStatus) => visible.filter((o) => o.status === st);
  const analise = by("analise");
  // loja aberta ou fechada como o cliente vê: segue o horário salvo e o botão do quadro, em qualquer aparelho
  const [store_, setStore_] = useState<StoreClock>(initialClock);
  const storeRef = useRef(initialClock);
  const [closeOpen, setCloseOpen] = useState(false);
  const applyClock = (c: StoreClock) => {
    const was = storeRef.current.open;
    storeRef.current = c;
    setStore_(c);
    if (was !== c.open) {
      say(c.open ? "loja-aberta" : "loja-fechada");
      setToast(c.open ? "A loja abriu: o cardápio já aceita pedidos." : c.manual?.state === "closed" ? "Loja pausada: o cardápio não aceita pedidos novos." : "A loja fechou.");
    }
  };
  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch(`/api/pedidos/loja?loja=${store.slug}`, { cache: "no-store" });
        if (res.ok && !stop) applyClock((await res.json()) as StoreClock);
      } catch { /* sem rede: tenta de novo */ }
    };
    const id = window.setInterval(pull, 15000);
    return () => { stop = true; window.clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.slug]);
  const [storeBusy, setStoreBusy] = useState(false);
  const setStoreState = async (acao: "abrir" | "fechar", motivo = "", minutos: number | null = null) => {
    setStoreBusy(true);
    try {
      const res = await fetch("/api/pedidos/loja", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: store.slug, acao, motivo, minutos }) });
      const data = await res.json();
      if (!res.ok) return setToast(data.erro ?? "Não deu para mudar a loja agora.");
      applyClock(data as StoreClock);
      setCloseOpen(false);
    } catch {
      setToast("Sem conexão. Tente de novo.");
    } finally {
      setStoreBusy(false);
    }
  };

  // pedido parado em Em análise: alarme e recado em repetição até alguém aceitar; a aba mostra quantos esperam
  // pedidos de exemplo que já abrem na tela não disparam alarme; pedidos reais (e os da simulação) sim
  const examples = useMemo(() => new Set(initial.orders.filter((o) => !o.id.startsWith("db_")).map((o) => o.id)), [initial.orders]);
  // pedido lançado pela equipe (balcão ou telefone, em qualquer computador) não dispara alarme: só o que chega do cardápio e do iFood
  const pendingAccept = s.orders.filter((o) => o.status === "analise" && !o.ifood?.waiting && !ownCodes.current.has(o.code) && !examples.has(o.id) && o.origin !== "balcao" && o.origin !== "telefone" && o.origin !== "mesa");
  const waitingIfood = pendingAccept.filter((o) => o.ifood).length;
  // o aceite automático do quadro não vale para o iFood
  const waiting = s.auto ? waitingIfood : pendingAccept.length;
  const analiseOpen = s.analiseOpen || waitingIfood > 0;
  useEffect(() => {
    const base = "Pedidos · Fornum";
    document.title = waiting ? `(${waiting}) Pedido novo · Fornum` : base;
    return () => { document.title = base; };
  }, [waiting]);
  useEffect(() => {
    if (soundOn && soundOk && waiting > 0) startOrderLoop();
    else stopOrderLoop();
  }, [soundOn, soundOk, waiting]);
  useEffect(() => () => stopOrderLoop(), []);
  const finalizedCount = s.finalizedBase + s.finalized.length;
  const needs = wa.enabled ? inbox.needs?.length ?? 0 : 0;
  const thread = s.threads.find((t) => t.id === s.selThread) ?? null;
  const courierName = (id: string | null) => initial.couriers.find((c) => c.id === id)?.name ?? "";
  // pedido real só sai com motoboy real; pedido de exemplo, com qualquer um
  const couriersFor = (o: Order) => (o.id.startsWith("db_") ? initial.couriers.filter((c) => !("example" in c && c.example)) : initial.couriers);
  // no iFood o telefone é um 0800: não tem WhatsApp
  const phoneOf = (o: Order & { print?: { phone?: string } }) => (o.ifood ? "" : o.print ? o.print.phone ?? "" : s.customers[o.customerId]?.phone ?? "");
  const codeOf = (o: Order) => deliveryCode(s.customers[o.customerId]?.phone ?? "");
  const finish = (o: Order, how: { code: boolean; reason?: string }) => {
    dispatch({ t: "advance", id: o.id });
    setToast(how.code ? `${o.code} entregue, código conferido.` : `${o.code} finalizado sem código: ${how.reason}.`);
  };

  // sem motoboy ninguém digita o código: a loja confirma a entrega
  const finishNoCourier = (o: Order) => {
    dispatch({ t: "advance", id: o.id });
    setToast(`${o.code} entregue.`);
  };

  const openChat = (id: number) => {
    inbox.setOpen(id);
    setWaOpen(true);
    setPanelView("conversas");
    if (newOpen) setNewHidden(true);
    // em tela estreita o painel fica abaixo do quadro
    window.setTimeout(() => document.querySelector(".wa")?.scrollIntoView({ block: "nearest" }), 0);
  };
  const acts: PanelActions = {
    accept: (id) => dispatch({ t: "accept", id }),
    advance: (id) => dispatch({ t: "advance", id }),
    sendOut: (o) => {
      moveTo(o.id, "entrega");
    },
    finishHere: setFinishFor,
  };

  // arrastar: regras para cada coluna de destino
  const moveTo = (id: string, to: OrderStatus) => {
    const o = s.orders.find((x) => x.id === id);
    if (!o || o.status === to) return;
    if (o.ifood && (to === "finalizado" || ORDER_RANK[to] < ORDER_RANK[o.status])) return dispatch({ t: "move", id, to });
    if (to === "entrega") {
      if (o.ifood && o.ifood.deliveredBy !== "MERCHANT") return setToast(`${o.code}: quem leva é o entregador ${art(o.ifood).do} ${appName(o.ifood)}.`);
      if (o.type !== "delivery") return setToast(`${o.code} é ${o.type === "mesa" ? `da mesa ${o.tableNumber}` : "retirada"}: não sai para entrega.`);
      return setPickCourierFor(o.id);
    }
    if (to === "finalizado" && o.type === "delivery" && !(o.status === "entrega" && !o.courierId)) {
      return setToast(`Entrega só finaliza com o código do cliente. Abra ${o.code} em Em entrega e digite o código.`);
    }
    if (o.ifood) return dispatch({ t: "move", id, to });
    const back = ORDER_RANK[to] < ORDER_RANK[o.status];
    dispatch({ t: "move", id, to });
    if (to === "finalizado") setToast(`${o.code} finalizado.`);
    else if (back) setToast(`${o.code} voltou para ${COL_LABEL[to]}.${o.status === "entrega" && o.courierId ? " Avise o motoboy." : ""}`);
  };
  const dropProps = (to: OrderStatus) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      if (overCol !== to) setOverCol(to);
    },
    onDragLeave: () => setOverCol((c) => (c === to ? null : c)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const id = e.dataTransfer.getData("text/plain") || dragId;
      setOverCol(null);
      setDragId(null);
      if (id) moveTo(id, to);
    },
    "data-over": overCol === to || undefined,
  });
  const dragProps = (o: Order) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData("text/plain", o.id);
      e.dataTransfer.effectAllowed = "move";
      setDragId(o.id);
    },
    onDragEnd: () => {
      setDragId(null);
      setOverCol(null);
    },
    "data-dragging": dragId === o.id || undefined,
  });
  const backButton = (o: Order) =>
    s.selOrder === o.id && PREV[o.status] && !o.ifood ? (
      <button type="button" className="btn btn--ghost btn--sm back-btn" onClick={() => moveTo(o.id, PREV[o.status]!)}>
        Voltar para {COL_LABEL[PREV[o.status]!]}
      </button>
    ) : null;

  const cancelButton = (o: Order) =>
    s.selOrder === o.id && o.ifood ? (
      <button type="button" className="btn btn--ghost btn--sm back-btn" disabled={!!o.ifood.waiting} onClick={() => setCancelFor(o.code)}>
        Cancelar {art(o.ifood).no} {appName(o.ifood)}
      </button>
    ) : null;

  const cols = analiseOpen ? "repeat(4, minmax(0, 1fr)) 44px" : "44px repeat(3, minmax(0, 1fr)) 44px";

  return (
    <StoreSlug.Provider value={store.slug}>
    <WhatsContext.Provider value={wa.enabled && inbox.connected ? { contacts: inbox.contacts, onChat: openChat } : {}}>
    <main className={`work${waOpen ? "" : " work--wa-closed"}`}>
      <section className="board" aria-labelledby="board-title">
        <div className="board-head">
          <h1 id="board-title">Pedidos de hoje</h1>
          <span className="board-clock num" aria-label={`Agora, ${clock(s.now)}`}>{clock(s.now)}</span>
          {liveOn !== null && (
            <span className={`tag ${liveOn ? "tag--ok" : "tag--muted"}`} title={liveOn ? "Pedidos feitos no cardápio entram aqui sozinhos" : "Sem banco de dados: só pedidos de exemplo"}>
              {liveOn ? "Cardápio conectado" : "Sem banco: só exemplo"}
            </span>
          )}
          {initial.demo && liveOn && (
            <span className="tag tag--muted" title="O Administrador desliga em Configurações, Modo de operação">Com pedidos de exemplo</span>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={soundOn}
            className="switch"
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              if (next) void unlockSound().then(setSoundOk);
            }}
            title="Pedido novo: alarme e recado em repetição até aceitar. Com aceite automático, um aviso só. Também avisa quando a loja abre e fecha"
          >
            <span className="switch-track"><span className="switch-knob" /></span>
            Som de pedido
          </button>
          <button type="button" role="switch" aria-checked={s.auto} className="switch" onClick={() => dispatch({ t: "toggleAuto" })}>
            <span className="switch-track"><span className="switch-knob" /></span>
            Aceite automático
          </button>
          <button
            type="button"
            className={`btn${sim ? " btn--live" : ""}`}
            onClick={() => setSim((v) => !v)}
            aria-pressed={sim}
            title="Simula pedidos chegando e a cozinha andando, para testar o fluxo"
          >
            {sim ? <IconPause /> : <IconPlay />}
            {sim ? "Parar simulação" : "Simular turno"}
          </button>
          <div className="seg" role="group" aria-label="Tipo de pedido">
            {(["todos", "delivery", "retirada", ...(diningNow.enabled ? (["mesa"] as const) : [])] as const).map((v) => (
              <button key={v} type="button" className="btn btn--ghost" aria-pressed={s.filter === v} onClick={() => dispatch({ t: "filter", v })}>
                {v === "todos" ? "Todos" : v === "delivery" ? "Delivery" : v === "retirada" ? "Retirada" : "Mesa"}
              </button>
            ))}
          </div>
          {printPrefs.auto && <span className="tag tag--ok">Impressão automática ligada</span>}
          <div className="board-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setPrintOpen(true)}>Impressão</button>
            <span className={`status-pill${store_.open ? "" : " status-pill--off"}`}>{storeLabel(store_)}</span>
            <button type="button" className="btn btn--ghost" disabled={storeBusy} onClick={() => (store_.open ? setCloseOpen(true) : void setStoreState("abrir"))}>
              {store_.open ? "Fechar loja" : "Abrir loja"}
            </button>
            <button type="button" className="btn btn--primary" onClick={() => { setNewHidden(false); setNewOpen(true); }}>
              <IconPlus />
              Novo pedido
            </button>
          </div>
        </div>

        {soundOn && !soundOk && (
          <div className="notice" role="status">
            <IconInfo size={18} />
            <span>
              <strong>Som ainda bloqueado pelo navegador.</strong> Clique em qualquer lugar desta tela uma vez para liberar o aviso de pedido novo.
            </span>
            <button type="button" className="btn btn--ghost" onClick={() => void unlockSound().then((ok) => { setSoundOk(ok); if (ok) playOrderAlert(); })}>Testar som</button>
          </div>
        )}

        {wa.enabled && inbox.renew && (
          <div className={`notice wa-renew${inbox.renew.state === "vencida" ? " notice--alert" : ""}`} role="status">
            <IconInfo size={18} />
            <span>{inbox.renew.state === "vencendo" && inbox.renew.until ? renewText(inbox.renew.until) : "A conexão do WhatsApp venceu: os avisos e o atendente estão parados."}</span>
            <Link className="btn btn--sm btn--ghost" href="/loja/integracoes#whatsapp">Reconectar</Link>
          </div>
        )}

        <Disputes list={disputes} storeSlug={store.slug} onSent={(code) => { setToast(`${code}: resposta enviada ao iFood.`); pullNow.current(); }} />
        {canceled.length > 0 && (
          <div className="notice notice--alert" role="alert">
            <IconAlert size={18} />
            <span>
              {canceled.map((c) => (
                <span key={c.code} className="ifood-canceled"><strong>{c.code} foi cancelado {art(c.app ? { app: c.app } : null).no} {appName(c.app ? { app: c.app } : null)}.</strong> {c.reason ? `${c.reason.replace(/[.\s]+$/, "")}. ` : ""}Avise a cozinha.</span>
              ))}
            </span>
            <button type="button" className="btn btn--ghost" onClick={() => setCanceled([])}>Entendi</button>
          </div>
        )}
        {soundOn && soundOk && waiting > 0 && (
          <div className="notice notice--alert" role="status">
            <IconAlert size={18} />
            <span>
              <strong>Alarme tocando: {waiting === 1 ? "1 pedido espera" : `${waiting} pedidos esperam`} aceite em Em análise.</strong> Ele para quando todos forem aceitos ou cancelados.
            </span>
          </div>
        )}
        {store_.manual?.state === "closed" && !store_.open && (
          <div className="notice notice--alert" role="status">
            <IconAlert size={18} />
            <span>
              <strong>Loja pausada{store_.manual.until ? ` até ${hhmm(store_.manual.until)}` : ""}.</strong>{" "}
              {store_.manual.reason ? `O cardápio mostra o aviso: “${store_.manual.reason}”. ` : ""}Não entram pedidos novos pelo cardápio. Balcão e telefone seguem liberados.
            </span>
          </div>
        )}
        {store_.manual?.state === "open" && (
          <div className="notice" role="status">
            <IconInfo size={18} />
            <span><strong>Loja aberta fora do horário{store_.manual.until ? `, até ${hhmm(store_.manual.until)}` : ""}.</strong> Depois disso, a loja fecha sozinha e volta a valer o horário de Configurações.</span>
            <button type="button" className="btn btn--ghost" disabled={storeBusy} onClick={() => void setStoreState("abrir")}>Mais 1 hora</button>
          </div>
        )}

        <div className="columns" style={{ gridTemplateColumns: cols }}>
          {analiseOpen ? (
            <Column title="Em análise" count={analise.length} onCollapse={() => dispatch({ t: "analise", open: false })} drop={dropProps("analise")}>
              {analise.length === 0 ? (
                <p className="empty">
                  {s.auto ? "Aceite automático ligado. Pedidos novos vão direto para Em preparo." : "Nenhum pedido esperando aceite."}
                </p>
              ) : (
                analise.map((o) => (
                  <div key={o.id} className="card-wrap" {...dragProps(o)}>
                    <OrderCard phone={phoneOf(o)} o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                    <div className="card-actions">
                      <button type="button" className="btn btn--sm" disabled={!!o.ifood?.waiting} onClick={() => dispatch({ t: "reject", id: o.id })}>Recusar</button>
                      <button type="button" className="btn btn--sm btn--strong" disabled={!!o.ifood?.waiting} onClick={() => dispatch({ t: "accept", id: o.id })}>
                        Aceitar {o.code}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </Column>
          ) : (
            <button type="button" className="strip" {...dropProps("analise")} onClick={() => dispatch({ t: "analise", open: true })} aria-label={`Abrir a coluna Em análise, ${analise.length} pedidos`}>
              <span className="strip-n num">{analise.length}</span>
              Em análise
              <span className="strip-note">{s.auto ? "aceite automático" : `${analise.length} aguardando`}</span>
            </button>
          )}

          <Column title="Em preparo" count={by("preparo").length} drop={dropProps("preparo")}>
            {by("preparo").length === 0 && <p className="empty">Cozinha livre.</p>}
            {by("preparo").map((o) => (
              <div key={o.id} className="card-wrap" {...dragProps(o)}>
                <OrderCard phone={phoneOf(o)} o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                {s.selOrder === o.id && (
                  <button type="button" className="btn btn--sm btn--block" disabled={!!o.ifood?.waiting} onClick={() => dispatch({ t: "advance", id: o.id })}>
                    <IconCheck size={14} /> Marcar como pronto
                  </button>
                )}
                {backButton(o)}
                {cancelButton(o)}
              </div>
            ))}
          </Column>

          <Column title="Pronto" count={by("pronto").length} drop={dropProps("pronto")}>
            {by("pronto").length === 0 && <p className="empty">Nada esperando motoboy, retirada ou mesa.</p>}
            {by("pronto").map((o) => (
              <div key={o.id} className="card-wrap" {...dragProps(o)}>
                <OrderCard phone={phoneOf(o)} o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier="" />
                {o.ifood?.deliveredBy === "IFOOD" ? (
                  <IfoodPickup code={o.ifood.pickupCode} app={appOf(o.ifood)} />
                ) : o.type === "delivery" ? (
                  <Dispatch
                    couriers={couriersFor(o)}
                    busy={!!o.ifood?.waiting}
                    onGo={(cid) => {
                      dispatch({ t: "advance", id: o.id, courierId: cid || undefined });
                      // no iFood o resumo abre depois que o iFood aceita a saída
                      if (!cid) setToast(`${o.code} saiu sem motoboy. Quando entregar, marque como entregue.`);
                      else if (!o.ifood) setSent({ orderId: o.id, courierId: cid });
                    }}
                  />
                ) : (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => dispatch({ t: "advance", id: o.id })}>
                    {o.type === "mesa" ? `Servido na mesa ${o.tableNumber}` : "Cliente retirou"}
                  </button>
                )}
                {o.ifood?.canFinish && (
                  <button type="button" className="btn btn--sm btn--block" disabled={!!o.ifood.waiting} onClick={() => setFinishFor(o)}>
                    Finalizar
                  </button>
                )}
                {backButton(o)}
                {cancelButton(o)}
              </div>
            ))}
          </Column>

          <Column title="Em entrega" count={by("entrega").length} drop={dropProps("entrega")}>
            {by("entrega").length === 0 && <p className="empty">Nenhuma entrega na rua.</p>}
            {by("entrega").map((o) => (
              <div key={o.id} className="card-wrap" {...dragProps(o)}>
                <OrderCard phone={phoneOf(o)} o={o} now={s.now} selected={s.selOrder === o.id} onPick={() => dispatch({ t: "pickOrder", id: o.id })} courier={courierName(o.courierId)} />
                {!o.ifood && !o.courierId && (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => finishNoCourier(o)}>
                    <IconCheck size={14} /> Marcar como entregue
                  </button>
                )}
                {s.selOrder === o.id && !o.ifood && o.courierId && <DeliveryCodeForm compact expected={codeOf(o)} onDone={(how) => finish(o, how)} />}
                {s.selOrder === o.id && o.ifood && o.ifood.deliveredBy !== "IFOOD" && (
                  <button type="button" className="btn btn--sm btn--block" onClick={() => dispatch({ t: "advance", id: o.id })}>
                    <IconCheck size={14} /> Marcar como entregue
                  </button>
                )}
                {o.ifood?.canFinish && (
                  <button type="button" className="btn btn--sm btn--block" disabled={!!o.ifood.waiting} onClick={() => setFinishFor(o)}>
                    Finalizar
                  </button>
                )}
                {backButton(o)}
                {cancelButton(o)}
              </div>
            ))}
          </Column>

          <button type="button" className="strip" {...dropProps("finalizado")} onClick={() => setFinalOpen(true)} aria-label={`Abrir os finalizados de hoje, ${finalizedCount} pedidos`}>
            <span className="strip-n num">{finalizedCount}</span>
            Finalizados
          </button>
        </div>
      </section>

      {waOpen && (waMode === "web" || wa.enabled) ? (
        <WebPanel
          order={s.orders.find((o) => o.id === s.selOrder) ?? s.finalized.find((o) => o.id === s.selOrder) ?? null}
          customer={(() => {
            const o = s.orders.find((x) => x.id === s.selOrder);
            return o ? s.customers[o.customerId] ?? null : null;
          })()}
          now={s.now}
          bands={bands}
          settings={settings}
          courierName={courierName}
          inbox={wa.enabled && inbox.connected ? inbox : null}
          modeSwitch={wa.enabled ? null : <ModeSwitch mode={waMode} onMode={setWaMode} />}
          onClose={() => setWaOpen(false)}
          view={panelView}
          onView={setPanelView}
          acts={acts}
          onFinish={finish}
          codeOf={codeOf}
          onSaveCustomer={(customer) => dispatch({ t: "saveCustomer", customer, threadId: "" })}
          onAddAddress={(customerId, address) => dispatch({ t: "addAddress", customerId, address })}
        />
      ) : waOpen ? (
        <WhatsAppPanel
          modeSwitch={<ModeSwitch mode={waMode} onMode={setWaMode} />}
          threads={s.threads}
          thread={thread}
          whatsapp={whatsapp}
          down={waDown}
          onReconnect={() => setWaDown(false)}
          onPick={(id) => dispatch({ t: "pickThread", id })}
          onSend={(text) => thread && dispatch({ t: "send", threadId: thread.id, text })}
          onClose={() => setWaOpen(false)}
          onOpenOrder={(code) => {
            const o = s.orders.find((x) => x.code === code);
            if (o) dispatch({ t: "pickOrder", id: o.id });
          }}
          orders={[...s.orders, ...s.finalized]}
          customers={s.customers}
          now={s.now}
          bands={bands}
          settings={settings}
          courierName={courierName}
          acts={acts}
          onFinish={finish}
          codeOf={codeOf}
          onSaveCustomer={(customer) => thread && dispatch({ t: "saveCustomer", customer, threadId: thread.id })}
          onAddAddress={(customerId, address) => dispatch({ t: "addAddress", customerId, address })}
        />
      ) : (
        <button type="button" className={`strip strip--wa${needs ? " strip--needs" : ""}`} onClick={() => setWaOpen(true)} aria-label={needs ? `Abrir o WhatsApp da loja. ${needsLabel(needs)}` : "Abrir o WhatsApp da loja"}>
          WhatsApp da loja
          {needs > 0 && <span className="strip-n strip-n--needs num">{needs}</span>}
          {(wa.enabled ? inbox.unread > 0 : s.threads.some((t) => t.unread)) && <span className="strip-n num">{wa.enabled ? inbox.unread : s.threads.reduce((n, t) => n + t.unread, 0)}</span>}
        </button>
      )}

      {pickCourierFor && (
        <CourierPickDialog
          order={s.orders.find((o) => o.id === pickCourierFor)!}
          couriers={couriersFor(s.orders.find((o) => o.id === pickCourierFor)!)}
          onCancel={() => setPickCourierFor(null)}
          onPick={(cid) => {
            dispatch({ t: "move", id: pickCourierFor, to: "entrega", courierId: cid || undefined });
            const picked = s.orders.find((o) => o.id === pickCourierFor);
            if (!cid) setToast(`${picked?.code} saiu sem motoboy. Quando entregar, marque como entregue.`);
            else if (!picked?.ifood) setSent({ orderId: pickCourierFor, courierId: cid });
            setPickCourierFor(null);
          }}
        />
      )}
      {sent && (
        <CourierMessageDialog storeUrl={storeUrl}
          order={s.orders.find((o) => o.id === sent.orderId) ?? null}
          courier={initial.couriers.find((c) => c.id === sent.courierId)!}
          store={store}
          onClose={() => setSent(null)}
        />
      )}
      {cancelFor && (
        <CancelIfoodDialog
          storeSlug={store.slug}
          code={cancelFor}
          app={appOf(s.orders.find((o) => o.code === cancelFor)?.ifood)}
          confirms={s.orders.some((o) => o.code === cancelFor && !!o.ifood?.app && o.status === "analise")}
          onClose={() => setCancelFor(null)}
          onSent={() => {
            setToast(`${cancelFor}: cancelamento enviado, aguardando a confirmação.`);
            setCancelFor(null);
            pullNow.current();
          }}
        />
      )}
      {finishFor && (
        <FinishIfoodDialog
          code={finishFor.code}
          app={appOf(finishFor.ifood)}
          onClose={() => setFinishFor(null)}
          onConfirm={() => {
            void ifoodAct(finishFor, "finalizar");
            setFinishFor(null);
          }}
        />
      )}
      {printQueue[0] && <AutoPrint key={printQueue[0].code} order={printQueue[0]} onDone={printNext} />}
      {printOpen && <PrintSettingsDialog storeUrl={storeUrl} onClose={() => setPrintOpen(false)} />}
      {newOpen && (
        <NewOrderDialog
          storeSlug={store.slug}
          city={store.city}
          menu={menu}
          bands={bands}
          settings={settings}
          dining={diningNow}
          hidden={newHidden}
          onClose={() => setNewOpen(false)}
          onCreated={(code) => {
            ownCodes.current.add(code);
            setNewOpen(false);
            setToast(`Pedido ${code} lançado. Ele aparece em Em análise em instantes.`);
          }}
        />
      )}
      {newOpen && newHidden && (
        <button type="button" className="btn btn--primary no-resume" onClick={() => setNewHidden(false)}>Voltar ao novo pedido</button>
      )}
      {closeOpen && <CloseStoreDialog busy={storeBusy} onCancel={() => setCloseOpen(false)} onConfirm={(m, min) => void setStoreState("fechar", m, min)} />}
      <FinalizedDialog open={finalOpen} onClose={() => setFinalOpen(false)} list={s.finalized} base={s.finalizedBase} courierName={courierName} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
    </WhatsContext.Provider>
    </StoreSlug.Provider>
  );
}

function Column({ title, count, onCollapse, children, drop }: { title: string; count: number; onCollapse?: () => void; children: React.ReactNode; drop?: React.HTMLAttributes<HTMLElement> & { "data-over"?: true } }) {
  const id = `col-${title.replace(/\s/g, "")}`;
  return (
    <section className="col" aria-labelledby={id} {...drop}>
      <div className="col-head">
        <h2 id={id}>
          {title} <span className="muted num">{count}</span>
        </h2>
        {onCollapse && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCollapse}>Recolher</button>
        )}
      </div>
      <div className="col-body">{children}</div>
    </section>
  );
}

function OrderCard({ o, now, selected, onPick, courier, phone }: { phone: string; o: Order; now: number; selected: boolean; onPick: () => void; courier: string }) {
  const age = now - o.createdAt;
  const late = lateBy(o, now);
  const pay = orderPayment(o);
  const x = o.ifood;
  return (
    <div className={`order-box${phone ? " order-box--phone" : ""}`}>
    <button type="button" className="order" aria-current={selected || undefined} onClick={onPick}>
      <span className="order-top">
        <strong className="num">{o.code}</strong>
        <span className={`order-age num${late ? " order-age--late" : ""}`}>{age} min</span>
      </span>
      <strong className="order-name">{o.customerName}</strong>
      {o.status !== "entrega" && o.status !== "pronto" && (
        <span className="order-items">
          {o.items.map((i, k) => (
            <span key={k}>
              {i.qty}x {i.name}
              {i.note && <small className="order-note">{i.note}</small>}
            </span>
          ))}
          {x?.notes && <small className="order-note">{x.notes}</small>}
        </span>
      )}
      <dl className="facts">
        {o.type === "mesa" ? (
          <>
            <dt>Consumo local</dt>
            <dd>mesa {o.tableNumber}</dd>
          </>
        ) : o.type === "retirada" ? (
          <>
            <dt>Retirada</dt>
            <dd>na loja</dd>
          </>
        ) : x?.deliveredBy === "IFOOD" ? (
          <>
            <dt>Entrega</dt>
            <dd>{o.status === "entrega" ? `Entregador ${art(x).do} ${appName(x)}` : `${art(x).pelo} ${appName(x)}`}</dd>
          </>
        ) : (
          <>
            {(courier || o.status === "entrega") && (
              <>
                <dt>Motoboy</dt>
                <dd>{courier || "sem motoboy"}</dd>
              </>
            )}
            <dt>Distância</dt>
            <dd>{o.distanceKm !== null ? km(o.distanceKm) : "sem rota"}</dd>
            {o.status === "entrega" && o.courierId ? (
              <>
                <dt>Repasse</dt>
                <dd>{money(o.courierPayoutCents)}</dd>
              </>
            ) : (
              <>
                <dt>Taxa</dt>
                <dd>{o.deliveryFeeCents ? money(o.deliveryFeeCents) : "grátis"}</dd>
              </>
            )}
          </>
        )}
        {o.status !== "entrega" && (
          <>
            <dt>Total</dt>
            <dd>{money(o.totalCents)}</dd>
          </>
        )}
      </dl>
      <span className="order-tags">
        {late > 0 && (
          <span className="tag tag--alert">
            <IconAlert size={12} />
            Passou {late} min do previsto
          </span>
        )}
        {o.scheduledFor && <span className="tag">Agendado para {scheduleText(o.scheduledFor)}</span>}
        {o.channel && o.channel !== "proprio" && <span className="tag tag--accent">{x ? `${appName(x)} #${x.displayId}` : o.channel === "ifood" ? "iFood" : "99Food"}</span>}
        {x?.deliveredBy === "IFOOD" && <span className="tag">Entrega {appName(x)}{x.pickupCode ? `, coleta ${x.pickupCode}` : ""}</span>}
        {x?.deliveredBy === "MERCHANT" && <span className="tag">Entrega própria</span>}
        {x && o.type === "retirada" && x.pickupCode && <span className="tag">{x.app ? "Código de retirada" : "Coleta"} {x.pickupCode}</span>}
        {x?.waiting && <span className="tag tag--muted">Aguardando {art(x).o} {appName(x)}</span>}
        {o.status === "preparo" && x?.autoReadyAt && <AutoReady at={x.autoReadyAt} className="tag tag--muted" />}
        {x?.ready?.failed && <span className="tag tag--alert">Não avisado {art(x).ao} {appName(x)}</span>}
        {x?.notice && <span className="tag tag--alert">{x.notice}</span>}
        {o.status === "pronto" && o.customerNotified && <span className="tag">Cliente avisado</span>}
        {o.type === "mesa" ? (
          <span className="tag tag--muted">Conta na mesa</span>
        ) : (
          <span className={`tag${pay.tone === "ok" ? " tag--ok" : pay.tone === "alert" ? " tag--alert" : ""}`}>{pay.text}</span>
        )}
      </span>
    </button>
    <WhatsButton phone={phone} name={o.customerName} compact />
    </div>
  );
}

function Dispatch({ couriers, onGo, busy }: { couriers: Courier[]; onGo: (id: string) => void; busy?: boolean }) {
  const [cid, setCid] = useState(couriers[0]?.id ?? "");
  if (couriers.length === 0)
    return <button type="button" className="btn btn--sm btn--strong btn--block" disabled={busy} onClick={() => onGo("")}>Saiu para entrega</button>;
  return (
    <div className="dispatch">
      <select aria-label="Motoboy" className="input input--sm" value={cid} onChange={(e) => setCid(e.target.value)}>
        {couriers.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
        <option value="">Sem motoboy</option>
      </select>
      <button type="button" className="btn btn--sm btn--strong" disabled={busy} onClick={() => onGo(cid)}>Saiu para entrega</button>
    </div>
  );
}

type PanelView = "conversa" | "pedido" | "cadastro";
type WebView = "conversas" | "whatsapp" | "pedido" | "cliente" | null;
/** As mesmas ações dos cartões do quadro, para a barra do pedido no painel. */
type PanelActions = { accept: (id: string) => void; advance: (id: string) => void; sendOut: (o: Order) => void; finishHere: (o: Order) => void };

const STATUS_LABEL: Record<OrderStatus, string> = {
  analise: "Em análise",
  preparo: "Em preparo",
  pronto: "Pronto",
  entrega: "Em entrega",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

function ModeSwitch({ mode, onMode }: { mode: "web" | "api"; onMode: (m: "web" | "api") => void }) {
  return (
    <label className="mode-switch">
      <span className="sr-only">Como o WhatsApp funciona</span>
      <select className="input" value={mode} onChange={(e) => onMode(e.target.value as "web" | "api")}>
        <option value="web">Agora: WhatsApp Web</option>
        <option value="api">Depois: API oficial</option>
      </select>
    </label>
  );
}

function WhatsAppPanel(props: {
  onFinish: (o: Order, how: { code: boolean; reason?: string }) => void;
  codeOf: (o: Order) => string;
  modeSwitch: React.ReactNode;
  threads: WaThread[];
  thread: WaThread | null;
  whatsapp: string;
  down: boolean;
  orders: Order[];
  customers: Record<string, Customer>;
  now: number;
  bands: DistanceBand[];
  settings: DeliverySettings;
  courierName: (id: string | null) => string;
  onReconnect: () => void;
  onPick: (id: string) => void;
  onSend: (text: string) => void;
  onClose: () => void;
  onOpenOrder: (code: string) => void;
  acts: PanelActions;
  onSaveCustomer: (c: Customer) => void;
  onAddAddress: (customerId: string, a: SavedAddress) => void;
}) {
  const { threads, thread, whatsapp, down } = props;
  const [q, setQ] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [view, setView] = useState<PanelView>("conversa");
  const unreadCount = threads.filter((t) => t.unread > 0).length;
  const list = useMemo(
    () => threads.filter((t) => (!onlyUnread || t.unread > 0) && t.name.toLowerCase().includes(q.trim().toLowerCase())),
    [threads, q, onlyUnread],
  );
  const order = thread?.orderCode ? props.orders.find((o) => o.code === thread.orderCode) ?? null : null;
  const customer = thread?.customerId ? props.customers[thread.customerId] ?? null : null;
  const current: PanelView = view === "pedido" && !order ? "conversa" : view === "cadastro" && !thread?.customerId ? "conversa" : view;

  return (
    <aside className="wa" aria-label="WhatsApp da loja">
      <div className="wa-head">
        <div className="wa-title">
          <strong>WhatsApp da loja</strong>
          {down ? <span className="wa-down">Desconectado</span> : <span className="wa-on">API oficial, {whatsapp}</span>}
        </div>
        {props.modeSwitch}
        <button type="button" className="btn btn--ghost btn--sm" onClick={props.onClose}>Recolher</button>
      </div>

      {down ? (
        <div className="wa-error">
          <IconAlert size={22} />
          <strong>O WhatsApp da loja caiu</strong>
          <p>As mensagens automáticas dos pedidos estão na fila e saem assim que reconectar. Abra o WhatsApp no celular da loja e leia o código de novo.</p>
          <button type="button" className="btn btn--primary" onClick={props.onReconnect}>Reconectar</button>
        </div>
      ) : (
        <div className={`wa-body${current !== "conversa" ? " wa-body--wide" : ""}`}>
          <div className="wa-list">
            <div className="wa-search">
              <label className="sr-only" htmlFor="busca-contato">Buscar contato</label>
              <span className="wa-search-box">
                <IconSearch size={14} />
                <input id="busca-contato" type="search" className="input" placeholder="Buscar contato" value={q} onChange={(e) => setQ(e.target.value)} />
              </span>
              <div className="wa-filters">
                <button type="button" className="btn btn--sm" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Todas</button>
                <button type="button" className="btn btn--sm" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
                  Não lidas {unreadCount > 0 && <span className="num">{unreadCount}</span>}
                </button>
              </div>
            </div>
            <div className="wa-contacts">
              {list.length === 0 && <p className="empty">Nenhuma conversa.</p>}
              {list.map((t) => {
                const last = t.messages[t.messages.length - 1];
                return (
                  <button key={t.id} type="button" className="ct" aria-current={thread?.id === t.id || undefined} onClick={() => props.onPick(t.id)}>
                    <span className="ct-top">
                      <strong style={{ fontWeight: t.unread ? 700 : 600 }}>{t.name}</strong>
                      <span className="num">{last?.time}</span>
                    </span>
                    <span className={`ct-kind ct-kind--${t.kind}`}>{t.kindLabel}</span>
                    <span className="ct-prev">
                      <span>{last?.text}</span>
                      {t.unread > 0 && <span className="ct-badge num">{t.unread}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {thread ? (
            <div className="wa-chat">
              <div className="wa-chat-head">
                <div>
                  <strong>{customer?.registered ? customer.name : thread.name}</strong>
                  <span className={`ct-kind ct-kind--${thread.kind}`}>{thread.kindLabel}</span>
                </div>
                <p className="num wa-phone">{thread.phone}{thread.info ? `. ${thread.info}` : ""}<WhatsButton phone={thread.phone} /></p>
                <div className="wa-tabs" role="tablist" aria-label={`Conversa com ${thread.name}`}>
                  <button type="button" role="tab" aria-selected={current === "conversa"} onClick={() => setView("conversa")}>Conversa</button>
                  {order && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={current === "pedido"}
                      onClick={() => {
                        setView("pedido");
                        props.onOpenOrder(order.code);
                      }}
                    >
                      Pedido {order.code}
                    </button>
                  )}
                  {thread.customerId && (
                    <button type="button" role="tab" aria-selected={current === "cadastro"} onClick={() => setView("cadastro")}>
                      Cadastro
                      {customer && !customer.registered && <span className="wa-tab-dot" aria-label="sem cadastro salvo" />}
                    </button>
                  )}
                </div>
              </div>

              {current === "conversa" && (
                <ChatView
                  key={thread.id}
                  thread={thread}
                  customer={customer}
                  bands={props.bands}
                  settings={props.settings}
                  onSend={props.onSend}
                  onAddAddress={props.onAddAddress}
                />
              )}
              {current === "pedido" && order && (
                <OrderView order={order} now={props.now} courier={props.courierName(order.courierId)} acts={props.acts} code={props.codeOf(order)} onFinish={(how) => props.onFinish(order, how)} />
              )}
              {current === "cadastro" && thread.customerId && (
                <CustomerView
                  key={thread.id}
                  thread={thread}
                  customer={customer}
                  bands={props.bands}
                  settings={props.settings}
                  onSave={props.onSaveCustomer}
                  onAddAddress={props.onAddAddress}
                />
              )}
            </div>
          ) : (
            <div className="wa-chat"><p className="empty">Escolha uma conversa.</p></div>
          )}
        </div>
      )}
    </aside>
  );
}

function ChatView(props: {
  thread: WaThread;
  customer: Customer | null;
  bands: DistanceBand[];
  settings: DeliverySettings;
  onSend: (text: string) => void;
  onAddAddress: (customerId: string, a: SavedAddress) => void;
}) {
  const { thread, customer } = props;
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [thread.messages.length]);
  const saved = (text: string) => customer?.addresses.some((a) => a.text.toLowerCase() === text.toLowerCase()) ?? false;

  return (
    <>
      <div className="wa-log" role="log" aria-label={`Mensagens com ${thread.name}`} ref={logRef}>
        {thread.messages.map((m, i) => {
          const addr = m.from === "in" && thread.customerId ? detectAddress(m.text) : null;
          return (
            <div key={i} className={`bubble-row bubble-row--${m.from}`}>
              <div className={`bubble bubble--${m.from}`}>
                {m.from === "auto" && <span className="bubble-auto">Automática</span>}
                {m.text}
                <span className="bubble-time num">{m.time}</span>
              </div>
              {addr && thread.customerId && (
                <AddressHint
                  text={addr}
                  saved={saved(addr)}
                  bands={props.bands}
                  settings={props.settings}
                  onSave={(a) => props.onAddAddress(thread.customerId!, a)}
                />
              )}
            </div>
          );
        })}
      </div>
      <form
        className="wa-compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          props.onSend(draft.trim());
          setDraft("");
        }}
      >
        <label className="sr-only" htmlFor="wa-msg">Mensagem para {thread.name}</label>
        <input id="wa-msg" className="input" autoComplete="off" placeholder="Escreva uma mensagem" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="btn" disabled={!draft.trim()}>Enviar</button>
      </form>
    </>
  );
}

// distância de verdade (Google, pelo servidor) para endereço digitado ou lido na conversa; guarda o resultado na tela
const StoreSlug = createContext("");
const kmCache = new Map<string, Promise<{ km: number } | { erro: string }>>();
function routeKm(slug: string, text: string) {
  const key = `${slug}|${text.trim().toLowerCase()}`;
  let p = kmCache.get(key);
  if (!p) {
    p = fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: slug, endereco: text }) })
      .then(async (r) => {
        const b = (await r.json().catch(() => ({}))) as { km?: number; erro?: string };
        return typeof b.km === "number" ? { km: b.km } : { erro: b.erro ?? "Não deu para calcular a distância." };
      })
      .catch(() => ({ erro: "Sem conexão para calcular a distância." }));
    p.then((r) => { if ("erro" in r) kmCache.delete(key); });
    kmCache.set(key, p);
  }
  return p;
}
function useRouteKm(text: string) {
  const slug = useContext(StoreSlug);
  const [r, setR] = useState<{ text: string; km?: number; erro?: string } | null>(null);
  useEffect(() => {
    let live = true;
    void routeKm(slug, text).then((x) => { if (live) setR({ text, ...x }); });
    return () => { live = false; };
  }, [slug, text]);
  return r && r.text === text ? r : null;
}

function AddressHint({ text, saved, bands, settings, onSave }: { text: string; saved: boolean; bands: DistanceBand[]; settings: DeliverySettings; onSave: (a: SavedAddress) => void }) {
  const r = useRouteKm(text);
  const dist = r?.km ?? null;
  const q = dist !== null ? quote(bands, settings, dist) : null;
  return (
    <div className="addr-hint">
      <span>
        {saved ? <IconCheck size={14} /> : <IconInfo size={14} />}
        {saved ? "Endereço salvo no cadastro" : "Endereço na mensagem"}
      </span>
      <strong>{text}</strong>
      <span className="addr-hint-q">
        {!r ? "Calculando a distância pelo Google…" : dist === null || !q ? r.erro : (
          <>
            {km(dist)} pela rota.{" "}
            {q.ok ? `Taxa ${q.feeCents ? money(q.feeCents) : "grátis"}, repasse ${money(q.payoutCents)}.` : `Fora do raio de ${settings.maxRadiusKm} km, só retirada.`}
          </>
        )}
      </span>
      {!saved && dist !== null && (
        <button type="button" className="btn btn--sm" onClick={() => onSave({ text, km: dist, source: "conversa" })}>
          Salvar no cadastro
        </button>
      )}
    </div>
  );
}

/** A 99Food pediu o cancelamento: a loja aceita ou recusa. */
function CancelAnswer({ code, app }: { code: string; app: MarketApp }) {
  const slug = useContext(StoreSlug);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (acao: "aceitarCancelamento" | "recusarCancelamento") => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/pedidos/${app}/${encodeURIComponent(code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: slug, acao }) }).catch(() => null);
    if (res?.ok) return;
    const data = (await res?.json().catch(() => null)) as { erro?: string } | null | undefined;
    setError(data?.erro ?? "Sem conexão. Tente de novo.");
    setBusy(false);
  };
  return (
    <>
      <div className="code-actions">
        <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send("recusarCancelamento")}>Recusar o cancelamento</button>
        <button type="button" className="btn btn--sm btn--danger" disabled={busy} onClick={() => void send("aceitarCancelamento")}>Aceitar o cancelamento</button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}

function OrderView({ order: o, now, courier, acts, code, onFinish }: { order: Order; now: number; courier: string; acts: PanelActions; code: string; onFinish: (how: { code: boolean; reason?: string }) => void }) {
  const subtotal = o.items.reduce((t, i) => t + i.qty * i.unitCents, 0);
  const pay = orderPayment(o);
  const x = o.ifood;
  const late = lateBy(o, now);
  // a próxima etapa, igual ao cartão do quadro; entrega da loja só finaliza com o código do cliente
  const [asking, setAsking] = useState<string | null>(null);
  const ownDelivery = o.status === "entrega" && !x && !!o.courierId;
  const advance = () => acts.advance(o.id);
  const next: { label: string; run: () => void; off?: boolean } | null =
    o.status === "analise" ? { label: "Aceitar", run: () => acts.accept(o.id), off: !!x?.waiting }
      : o.status === "preparo" ? { label: "Marcar pronto", run: advance, off: !!x?.waiting }
      : o.status === "pronto" && o.type !== "delivery" ? { label: o.type === "mesa" ? `Servido na mesa ${o.tableNumber}` : "Cliente retirou", run: advance }
      : o.status === "pronto" && x?.deliveredBy !== "IFOOD" ? { label: "Saiu para entrega", run: () => acts.sendOut(o), off: !!x?.waiting }
      : ownDelivery ? { label: "Finalizar", run: () => setAsking(asking === o.code ? null : o.code) }
      : o.status === "entrega" && x?.deliveredBy !== "IFOOD" ? { label: "Marcar como entregue", run: advance }
      : null;
  return (
    <>
    <div className="od-bar">
      <div className="od-actions">
        {next && (
          <button type="button" className="btn btn--primary od-next" disabled={next.off} aria-expanded={ownDelivery ? asking === o.code : undefined} onClick={next.run}>
            <IconCheck size={14} /> {next.label}
          </button>
        )}
        <PrintComanda key={o.code} order={o} />
      </div>
      {x?.canFinish && (o.status === "pronto" || o.status === "entrega") && (
        <button type="button" className="btn btn--sm btn--block" disabled={!!x.waiting} onClick={() => acts.finishHere(o)}>Finalizar</button>
      )}
      {ownDelivery && asking === o.code && <DeliveryCodeForm expected={code} onDone={onFinish} />}
    </div>
    <div className="wa-detail">
      <div className="detail-top">
        <span className={`tag${o.status === "finalizado" ? " tag--ok" : " tag--accent"}`}>{STATUS_LABEL[o.status]}</span>
        <span className="muted num">Feito às {clock(o.createdAt)}, há {now - o.createdAt} min</span>
        {late > 0 && <span className="tag tag--alert"><IconAlert size={12} />Passou {late} min do previsto</span>}
        {o.scheduledFor && <span className="tag">Agendado para {scheduleText(o.scheduledFor)}</span>}
        {x && <span className="tag tag--accent">{appName(x)} #{x.displayId}</span>}
        {x?.waiting && <span className="tag tag--muted">Aguardando {art(x).o} {appName(x)}</span>}
        {o.status === "preparo" && x?.autoReadyAt && <AutoReady at={x.autoReadyAt} className="tag tag--muted" />}
        {x?.ready?.failed && <span className="tag tag--alert">Não avisado {art(x).ao} {appName(x)}</span>}
      </div>
      {x?.notice && <p className="notice notice--alert">{x.notice}</p>}
      {x?.notes && <p className="notice">{x.notes}</p>}
      {x?.app && (x.localizer || x.cutlery) && (
        <p className="notice">{[x.localizer && `Localizador ${x.localizer}`, x.cutlery && `Talheres: ${x.cutlery}`].filter(Boolean).join(". ")}</p>
      )}
      {x?.cancelRequest && <CancelAnswer code={o.code} app={appOf(x)} />}

      <section aria-label="Itens">
        <h3>Itens</h3>
        <ul className="detail-items">
          {o.items.map((i, k) => (
            <li key={k}>
              <span className="num">{i.qty}x</span>
              <span>{i.name}{i.note && <small>{i.note}</small>}{i.unlinked && <small>sem vínculo</small>}</span>
              <span className="num">{money(i.qty * i.unitCents)}</span>
            </li>
          ))}
        </ul>
        <dl className="kv">
          <dt>Subtotal</dt>
          <dd>{money(subtotal)}</dd>
          {o.type === "delivery" && (
            <>
              <dt>Taxa de entrega{o.distanceKm !== null ? `, ${km(o.distanceKm)}` : ""}</dt>
              <dd>{x?.deliveredBy === "IFOOD" ? `${art(x).pelo} ${appName(x)}` : o.deliveryFeeCents ? money(o.deliveryFeeCents) : "grátis"}</dd>
            </>
          )}
          {x?.app && x.totals.additionalFeesCents > 0 && (
            <>
              <dt>Taxa de serviço</dt>
              <dd>{money(x.totals.additionalFeesCents)}</dd>
            </>
          )}
          {x && x.benefits.merchantCents > 0 && (
            <>
              <dt>Desconto da loja</dt>
              <dd>−{money(x.benefits.merchantCents)}</dd>
            </>
          )}
          <dt><strong>{x ? "Venda da loja" : "Total"}</strong></dt>
          <dd><strong>{money(o.totalCents)}</strong></dd>
        </dl>
        {x && x.benefits.ifoodCents > 0 && <p className="muted">{x.app ? `Desconto pago pela 99Food: ${money(x.benefits.ifoodCents)}.` : `Cupom do iFood de ${money(x.benefits.ifoodCents)}: o iFood repassa esse valor à loja.`}</p>}
        {x && x.totals.additionalFeesCents > 0 && <p className="muted">Taxa de serviço {art(x).do} {appName(x)} ({money(x.totals.additionalFeesCents)}) não entra na venda da loja.</p>}
      </section>

      <section aria-label="Pagamento">
        <h3>Pagamento</h3>
        <span className={`tag${pay.tone === "ok" ? " tag--ok" : ""}`}>{pay.text}</span>
      </section>

      <section aria-label={o.type === "delivery" ? "Entrega" : "Retirada"}>
        <h3>{o.type === "delivery" ? "Entrega" : "Retirada"}</h3>
        {x?.deliveredBy === "IFOOD" ? (
          <>
            <p style={{ fontSize: "var(--t-sm)" }}>{o.address}</p>
            {o.status === "entrega" ? <p className="ifood-pickup">Entregador {art(x).do} {appName(x)}</p> : <IfoodPickup code={x.pickupCode} app={appOf(x)} />}
          </>
        ) : o.type === "delivery" ? (
          <dl className="kv">
            <dt>Endereço</dt>
            <dd>{o.address ?? "não informado"}</dd>
            <dt>Distância pela rota</dt>
            <dd>{o.distanceKm !== null ? km(o.distanceKm) : "—"}</dd>
            <dt>Motoboy</dt>
            <dd>{courier || (o.status === "entrega" || o.status === "finalizado" ? "sem motoboy" : "ainda não saiu")}</dd>
            {(o.courierId || (o.status !== "entrega" && o.status !== "finalizado")) && (
              <>
                <dt>Repasse do motoboy</dt>
                <dd>{money(o.courierPayoutCents)}</dd>
              </>
            )}
            <dt>Previsão</dt>
            <dd>até {clock(o.createdAt + o.promisedMin)}</dd>
          </dl>
        ) : (
          <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Cliente retira na loja{o.scheduledFor ? `, ${scheduleText(o.scheduledFor)}` : ""}.</p>
        )}
      </section>

    </div>
    </>
  );
}

function CustomerView(props: {
  thread: WaThread;
  customer: Customer | null;
  source?: "whatsapp" | "pedido";
  bands: DistanceBand[];
  settings: DeliverySettings;
  onSave: (c: Customer) => void;
  onAddAddress: (customerId: string, a: SavedAddress) => void;
}) {
  const { thread, customer } = props;
  const fromOrder = props.source === "pedido";
  const base: Customer = customer ?? {
    id: thread.customerId!, name: thread.name, phone: thread.phone, orders: 0, lastOrder: null,
    avgTicketCents: 0, totalCents: 0, segment: "novo_contato", addresses: [], registered: false, marketingOptIn: false,
  };
  const [name, setName] = useState(base.registered ? base.name : thread.name);
  const [notes, setNotes] = useState(base.notes ?? "");
  const [newAddr, setNewAddr] = useState("");
  const [addrBusy, setAddrBusy] = useState(false);
  const [addrErr, setAddrErr] = useState<string | null>(null);
  const slug = useContext(StoreSlug);
  const [savedMsg, setSavedMsg] = useState(false);
  const addresses = customer?.addresses ?? [];

  return (
    <form
      className="wa-detail"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        props.onSave({ ...base, name: name.trim(), phone: thread.phone, notes: notes.trim() || undefined, addresses });
        setSavedMsg(true);
      }}
    >
      {!base.registered && (
        <div className="notice">
          <IconInfo size={18} />
          <span><strong>Nome e telefone vieram do WhatsApp.</strong> Confira o nome e salve para virar cliente da loja.</span>
        </div>
      )}
      <label className="field">
        <span>Nome</span>
        <input className="input" value={name} onChange={(e) => { setName(e.target.value); setSavedMsg(false); }} aria-invalid={!name.trim() || undefined} />
        {!fromOrder && <small className="muted" style={{ fontSize: "var(--t-xs)" }}>No WhatsApp aparece como “{thread.name}”.</small>}
      </label>
      <div className="field">
        <span>Telefone</span>
        <input className="input num" value={thread.phone} readOnly aria-readonly="true" />
        <small className="muted" style={{ fontSize: "var(--t-xs)" }}>{fromOrder ? "O cliente informou no cardápio. Identifica o cliente e não muda." : "Vem do WhatsApp e identifica o cliente. Não muda."}</small>
      </div>

      <div className="field">
        <span>Endereços</span>
        {addresses.length === 0 ? (
          <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Nenhum endereço ainda. {fromOrder ? "Os endereços dos pedidos feitos no cardápio entram aqui sozinhos." : "Se o cliente mandar o endereço na conversa, aparece um botão para salvar aqui."}</p>
        ) : (
          <ul className="addr-list">
            {addresses.map((a) => {
              const q = quote(props.bands, props.settings, a.km);
              return (
                <li key={a.text}>
                  <strong>{a.text}</strong>
                  <span>
                    {km(a.km)}, {q.ok ? `taxa ${q.feeCents ? money(q.feeCents) : "grátis"}` : "fora do raio"}.{" "}
                    {a.source === "conversa" ? "Salvo da conversa." : a.source === "cardapio" ? "Do cardápio." : "Digitado pela loja."}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="tester-form">
          <label className="sr-only" htmlFor="novo-end">Novo endereço</label>
          <input id="novo-end" className="input" placeholder="Rua, número e bairro" value={newAddr} onChange={(e) => setNewAddr(e.target.value)} />
          <button
            type="button"
            className="btn"
            disabled={!newAddr.trim() || !customer || addrBusy}
            title={customer ? undefined : "Salve o cadastro primeiro"}
            onClick={async () => {
              const text = newAddr.trim();
              setAddrBusy(true);
              setAddrErr(null);
              const r = await routeKm(slug, text);
              setAddrBusy(false);
              if ("erro" in r) return setAddrErr(r.erro);
              props.onAddAddress(base.id, { text, km: r.km, source: "loja" });
              setNewAddr("");
            }}
          >
            {addrBusy ? "Calculando…" : "Adicionar"}
          </button>
        </div>
        {addrErr && <p className="field-error" role="alert">{addrErr}</p>}
      </div>

      <label className="field">
        <span>Observações</span>
        <textarea className="input" placeholder="Ex.: interfone quebrado, ligar ao chegar" value={notes} onChange={(e) => { setNotes(e.target.value); setSavedMsg(false); }} />
      </label>

      {base.orders > 0 && (
        <dl className="kv">
          <dt>Pedidos</dt>
          <dd>{base.orders}</dd>
          <dt>Ticket médio</dt>
          <dd>{money(base.avgTicketCents)}</dd>
          <dt>Total gasto</dt>
          <dd>{money(base.totalCents)}</dd>
        </dl>
      )}

      {savedMsg && <div className="notice notice--ok" role="status">Cadastro salvo.</div>}
      <button type="submit" className="btn btn--primary" disabled={!name.trim()}>
        {base.registered ? "Salvar alterações" : "Salvar cadastro"}
      </button>
    </form>
  );
}

/** Painel ao lado do quadro. Com a API oficial conectada, mostra as conversas; sem ela, só abre o WhatsApp Web
 *  (pedido e cadastro vêm do que o cliente preencheu no cardápio). No Fornum para computador o WhatsApp Web já fica ao lado. */
function WebPanel(props: {
  onFinish: (o: Order, how: { code: boolean; reason?: string }) => void;
  codeOf: (o: Order) => string;
  order: Order | null;
  customer: Customer | null;
  now: number;
  bands: DistanceBand[];
  settings: DeliverySettings;
  courierName: (id: string | null) => string;
  modeSwitch: React.ReactNode;
  inbox: InboxState | null;
  onClose: () => void;
  view: WebView;
  onView: (v: WebView) => void;
  acts: PanelActions;
  onSaveCustomer: (c: Customer) => void;
  onAddAddress: (customerId: string, a: SavedAddress) => void;
}) {
  const { order, customer, inbox } = props;
  const desktop = useDesktop();
  const { view, onView: setView } = props;
  const home = inbox ? "conversas" : "whatsapp";
  const current = view === null || ((view === "pedido" || view === "cliente") && !order) || (view === "conversas" && !inbox) || (view === "whatsapp" && desktop && inbox) ? home : view;
  // no iFood o telefone é um 0800 com localizador: não tem conversa no WhatsApp
  const digits = order?.ifood ? "" : customer?.phone.replace(/\D/g, "") ?? "";
  const pseudo: WaThread | null = customer
    ? { id: `web-${customer.id}`, customerId: customer.id, name: customer.name, phone: customer.phone, kind: "cliente", kindLabel: "", info: "", orderCode: order?.code ?? null, unread: 0, messages: [] }
    : null;
  return (
    <aside className="wa" aria-label={inbox ? "WhatsApp da loja" : "WhatsApp Web da loja"}>
      <div className="wa-head">
        <div className="wa-title">
          <strong>WhatsApp da loja</strong>
          <span className="wa-on">{inbox ? `API oficial${inbox.phone ? `, ${inbox.phone}` : ""}` : "WhatsApp Web"}</span>
          {inbox?.test && <span className="tag tag--muted" style={{ alignSelf: "flex-start" }}>Número de teste da Meta</span>}
        </div>
        {props.modeSwitch}
        <button type="button" className="btn btn--ghost btn--sm" onClick={props.onClose}>Recolher</button>
      </div>
      {!!inbox?.needs?.length && (
        <button type="button" className="wa-needs" onClick={() => { inbox.setOpen(null); setView("conversas"); }}>
          <IconAlert size={16} /> {needsLabel(inbox.needs.length)}
        </button>
      )}
      <div className="wa-chat">
        <div className="wa-chat-head">
          {current === "conversas" ? null : order ? (
            <>
              <div>
                <strong>{order.customerName}</strong>
                <span className="muted num" style={{ fontSize: "var(--t-xs)" }}>{order.code}</span>
              </div>
              <p className="num wa-phone">
                {order.ifood ? (order.ifood.localizer ? `${order.customerPhone}, localizador ${order.ifood.localizer}` : order.customerPhone) : customer?.phone || "Telefone não informado"}
                <WhatsButton phone={digits} />
              </p>
            </>
          ) : (
            <p>Clique num pedido do kanban para ver os detalhes e abrir a conversa do cliente.</p>
          )}
          <div className="wa-tabs" role="tablist" aria-label="Painel ao lado do kanban">
            {inbox && <button type="button" role="tab" aria-selected={current === "conversas"} onClick={() => setView("conversas")}>Conversas{inbox.unread > 0 && <span className="ct-badge num">{inbox.unread}</span>}</button>}
            {!desktop && <button type="button" role="tab" aria-selected={current === "whatsapp"} onClick={() => setView("whatsapp")}>{inbox ? "WhatsApp Web" : "WhatsApp"}</button>}
            {order && <button type="button" role="tab" aria-selected={current === "pedido"} onClick={() => setView("pedido")}>Pedido {order.code}</button>}
            {order && customer && !order.ifood && <button type="button" role="tab" aria-selected={current === "cliente"} onClick={() => setView("cliente")}>Cliente</button>}
          </div>
        </div>
        {current === "conversas" && inbox && <LiveChats inbox={inbox} />}
        {current === "whatsapp" && desktop && <p className="empty">O WhatsApp Web está aberto ao lado, no app do Fornum.</p>}
        {current === "whatsapp" && !desktop && (
          <div className="web-slot">
            <div className="web-slot-frame">
              <strong>Aqui fica o WhatsApp Web da loja</strong>
              <p>No app do Fornum para computador, o WhatsApp Web abre neste espaço, do mesmo jeito que em web.whatsapp.com. No navegador, ele abre em outra aba.</p>
              <div className="page-actions" style={{ justifyContent: "center" }}>
                {order && digits && (
                  <a className="btn btn--primary" href={`https://web.whatsapp.com/send?phone=55${digits}`} target="_blank" rel="noreferrer">
                    Abrir conversa com {order.customerName}
                  </a>
                )}
                <a className="btn" href="https://web.whatsapp.com" target="_blank" rel="noreferrer">Abrir WhatsApp Web</a>
              </div>
            </div>
            <p className="notice">
              <IconInfo size={18} />
              <span>
                {inbox ? (
                  <><strong>WhatsApp conectado ao Fornum.</strong> As conversas, inclusive o que sair pelo celular, ficam na aba Conversas.</>
                ) : (
                  <><strong>O WhatsApp da loja ainda não está conectado ao Fornum.</strong> Nome, telefone e endereço vêm do pedido feito no cardápio. O Administrador conecta o número em Integrações para ver as conversas aqui.</>
                )}
              </span>
            </p>
          </div>
        )}
        {current === "pedido" && order && (
          <OrderView order={order} now={props.now} courier={props.courierName(order.courierId)} acts={props.acts} code={props.codeOf(order)} onFinish={(how) => props.onFinish(order, how)} />
        )}
        {current === "cliente" && pseudo && !order?.ifood && (
          <CustomerView
            key={pseudo.id}
            thread={pseudo}
            customer={customer}
            source="pedido"
            bands={props.bands}
            settings={props.settings}
            onSave={props.onSaveCustomer}
            onAddAddress={props.onAddAddress}
          />
        )}
      </div>
    </aside>
  );
}

const needsLabel = (n: number) => (n === 1 ? "1 conversa precisa de atendimento" : `${n} conversas precisam de atendimento`);

function storeLabel(c: StoreClock) {
  if (c.manual?.state === "closed" && !c.open) return "Loja pausada";
  if (c.manual?.state === "open") return "Aberta fora do horário";
  return c.open ? "Loja aberta" : "Loja fechada";
}

const PAUSE_REASONS = ["Muito movimento, voltamos em instantes", "Falta de ingrediente", "Problema técnico", "Fechamos mais cedo hoje"];

/** Fechar (pausar) a loja, com o motivo que aparece no cardápio. */
const PAUSE_TIMES: Array<{ min: number | null; label: string }> = [
  { min: 15, label: "15 min" },
  { min: 30, label: "30 min" },
  { min: 45, label: "45 min" },
  { min: 60, label: "1 hora" },
  { min: null, label: "Fechar no turno" },
];

function CloseStoreDialog({ busy, onCancel, onConfirm }: { busy: boolean; onCancel: () => void; onConfirm: (motivo: string, minutos: number | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [motivo, setMotivo] = useState("");
  const [min, setMin] = useState<number | null>(15);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onCancel} aria-labelledby="close-title">
      <div className="modal-head">
        <h2 id="close-title">Fechar a loja agora?</h2>
      </div>
      <div className="modal-body">
        <fieldset className="field">
          <legend>Por quanto tempo</legend>
          <div className="chips" role="radiogroup" aria-label="Tempo da pausa">
            {PAUSE_TIMES.map((t) => (
              <button key={t.label} type="button" role="radio" className="btn btn--ghost" aria-checked={min === t.min} aria-pressed={min === t.min} onClick={() => setMin(t.min)}>{t.label}</button>
            ))}
          </div>
        </fieldset>
        <p className="muted">
          {min ? `O cardápio volta a aceitar pedidos sozinho em ${min === 60 ? "1 hora" : `${min} minutos`}.` : "O cardápio fica fechado até o fim do turno de hoje."} Dá para abrir antes pelo botão. Pedidos em andamento seguem normais.
        </p>
        <label className="field">
          <span>Motivo para o cliente (opcional)</span>
          <input className="input" value={motivo} maxLength={140} onChange={(e) => setMotivo(e.target.value)} placeholder="Aparece no cardápio por 15 segundos" />
        </label>
        <div className="chips" role="group" aria-label="Motivos prontos">
          {PAUSE_REASONS.map((r) => (
            <button key={r} type="button" className="btn btn--ghost" aria-pressed={motivo === r} onClick={() => setMotivo(r)}>{r}</button>
          ))}
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => onConfirm(motivo, min)}>{min ? "Pausar" : "Fechar no turno"}</button>
      </div>
    </dialog>
  );
}

function CourierPickDialog({ order, couriers, onCancel, onPick }: { order: Order; couriers: Courier[]; onCancel: () => void; onPick: (id: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [cid, setCid] = useState(couriers[0]?.id ?? "");
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onCancel} aria-labelledby="pick-title">
      <div className="modal-head">
        <h2 id="pick-title">Quem leva o {order.code}?</h2>
      </div>
      <div className="modal-body">
        <label className="field">
          <span>Motoboy</span>
          <select className="input" value={cid} onChange={(e) => setCid(e.target.value)}>
            {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="">Sem motoboy</option>
          </select>
        </label>
        {!cid && <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Sem repasse e fora do acerto. Quando o pedido for entregue, marque como entregue no quadro.</p>}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn btn--primary" onClick={() => onPick(cid)}>Saiu para entrega</button>
      </div>
    </dialog>
  );
}

/** Resumo que sai para o motoboy quando o pedido sai para entrega. Agora: mensagem pronta no WhatsApp; com a API oficial, vai sozinha. */
function CourierMessageDialog({ order, courier, store, storeUrl, onClose }: { order: Order | null; courier: Courier; store: Store; storeUrl: string; onClose: () => void }) {
  const desktop = useDesktop();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  if (!order) return null;
  const appUrl = `${storeUrl || window.location.origin}/m/${courier.token}`;
  const text = courierMessage(order, courier, store, appUrl);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="msg-title">
      <div className="modal-head">
        <h2 id="msg-title">Resumo para {courier.name}</h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Fechar</button>
      </div>
      <div className="modal-body">
        <p className="muted" style={{ fontSize: "var(--t-sm)" }}>{order.code} saiu com {courier.name}. {desktop ? "No app, a mensagem é copiada: cole na conversa e envie." : "A mensagem já está pronta: no WhatsApp, é só apertar enviar."}</p>
        <pre className="msg-preview">{text}</pre>
        {order.address && (
          <a className="btn" href={routeUrl(store, order.address)} target="_blank" rel="noreferrer">Ver a rota no Google Maps</a>
        )}
      </div>
      <div className="modal-foot">
        <a className="btn" href={`/m/${courier.token}`} target="_blank" rel="noreferrer">Ver o app do motoboy</a>
        <a className="btn btn--primary" href={waLink(courier.phone, text)} target="_blank" rel="noreferrer" onClick={(e) => { openOnDesktop(e, courier.phone, text); onClose(); }}>Enviar no WhatsApp</a>
      </div>
    </dialog>
  );
}

function FinalizedDialog({ open, onClose, list, base, courierName }: { open: boolean; onClose: () => void; list: Order[]; base: number; courierName: (id: string | null) => string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="fin-title">
      <div className="modal-head">
        <h2 id="fin-title">Finalizados hoje <span className="muted num">{base + list.length}</span></h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Fechar</button>
      </div>
      <div className="modal-body">
        {list.length === 0 ? (
          <p className="muted">Os {base} pedidos de antes da abertura desta tela aparecem no histórico. Os que você finalizar agora entram aqui.</p>
        ) : (
          <ul className="fin-list">
            {list.map((o) => (
              <li key={o.id}>
                <strong className="num">{o.code}</strong> {o.customerName}
                <span className="muted">{o.type === "retirada" ? "retirada" : o.ifood?.deliveredBy === "IFOOD" ? `entregue ${art(o.ifood).pelo} ${appName(o.ifood)}` : o.courierId ? `entregue por ${courierName(o.courierId)}` : "entregue sem motoboy"}</span>
                <span className="num">{money(o.totalCents)}</span>
                {o.ifood?.concluded && <span className="tag tag--ok">Concluído {art(o.ifood).no} {appName(o.ifood)}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}

// preferência do som, guardada neste computador
const SOUND_KEY = "fornum:som";
function readSound() {
  try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; }
}
function writeSound(on: boolean) {
  try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* sem armazenamento */ }
  window.dispatchEvent(new Event(SOUND_KEY));
}
function subscribeSound(cb: () => void) {
  window.addEventListener(SOUND_KEY, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(SOUND_KEY, cb); window.removeEventListener("storage", cb); };
}
