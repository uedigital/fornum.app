"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { quote, type Quote } from "@/lib/delivery";
import type { MenuPick } from "@/lib/menu-price";
import { track } from "@/lib/track";
import type { DeliverySettings, DistanceBand, PaymentMethod, Store } from "@/lib/types";

export interface CartLine {
  key: string;
  name: string;
  detail?: string;
  qty: number;
  unitCents: number;
  /** o que o cliente escolheu; o servidor refaz o preço a partir disso */
  pick: MenuPick;
}

/** Endereço com a distância calculada pelo servidor. `found` = como o Google entendeu (sem ele, é endereço antigo e pede de novo). */
export interface CartAddress {
  text: string;
  km: number;
  found?: string;
}

export interface PlacedOrder {
  code: string;
  method: PaymentMethod;
  totalCents: number;
  address: string | null;
  etaMin: number;
  placedAt: string;
  /** chave do link de acompanhamento */
  token?: string;
  /** loja fechada: para a abertura ou um horário agendado */
  when?: "agora" | "abertura" | number;
  /** horário agendado (ms), para mostrar na confirmação */
  scheduledFor?: number | null;
  /** o cliente marcou para usar o cashback */
  useCashback?: boolean;
}

interface CartState {
  store: Store;
  /** formas de receber ligadas pela loja */
  offers: { delivery: boolean; pickup: boolean };
  /** Pix e cartão pelo cardápio (Mercado Pago configurado) */
  online: boolean;
  bands: DistanceBand[];
  settings: DeliverySettings;
  lines: CartLine[];
  add: (l: Omit<CartLine, "key">) => void;
  setQty: (key: string, qty: number) => void;
  clear: () => void;
  /** a sacola salva na sessão já foi restaurada */
  ready: boolean;
  /** troca a sacola inteira (link do atendente do WhatsApp) */
  replace: (l: Omit<CartLine, "key">[]) => void;
  mode: "delivery" | "retirada";
  setMode: (m: "delivery" | "retirada") => void;
  address: CartAddress | null;
  /** endereço que veio no link do atendente e ainda não foi calculado: preenche o campo */
  addressDraft: string;
  setAddressDraft: (a: string) => void;
  setAddress: (a: CartAddress | null) => void;
  subtotalCents: number;
  delivery: Quote | null;
  totalCents: number;
  count: number;
  placed: PlacedOrder | null;
  place: (o: PlacedOrder, clearLines?: boolean) => void;
}

const Ctx = createContext<CartState | null>(null);

function load<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* sessão sem armazenamento: o carrinho vive só na memória */
  }
}

export function CartProvider({ store, bands, settings, online, offers, children }: { store: Store; offers: CartState["offers"]; online: boolean; bands: DistanceBand[]; settings: DeliverySettings; children: React.ReactNode }) {
  const k = `fornum:${store.slug}`;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [chosen, setMode] = useState<"delivery" | "retirada">("delivery");
  // o que a loja desligou não vale, nem salvo na sessão nem vindo da sacola do atendente
  const mode = !offers.delivery ? "retirada" : !offers.pickup ? "delivery" : chosen;
  const [address, setAddress] = useState<CartAddress | null>(null);
  const [addressDraft, setAddressDraft] = useState("");
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const s = load(k, null as null | { lines: CartLine[]; mode: "delivery" | "retirada"; address: CartAddress | null; placed: PlacedOrder | null });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restaura a sacola salva na sessão depois da hidratação
    if (s) { setLines(s.lines.filter((l) => l.pick)); setMode(s.mode); setAddress(s.address?.found ? s.address : null); setPlaced(s.placed); }
    setReady(true);
  }, [k]);
  useEffect(() => {
    if (ready) save(k, { lines, mode, address, placed });
  }, [k, ready, lines, mode, address, placed]);

  const value = useMemo<CartState>(() => {
    const subtotalCents = lines.reduce((t, l) => t + l.qty * l.unitCents, 0);
    const delivery = mode === "delivery" && address ? quote(bands, settings, address.km, subtotalCents) : null;
    const fee = delivery && delivery.ok ? delivery.feeCents : 0;
    return {
      store, offers, online, bands, settings, lines, mode, setMode, address, setAddress, addressDraft, setAddressDraft, placed,
      add: (l) => {
        track("add_to_cart", { valueCents: l.qty * l.unitCents, items: [{ id: l.pick.productId, name: l.name, priceCents: l.unitCents, qty: l.qty }] });
        setLines((ls) => {
          const key = JSON.stringify(l.pick);
          const found = ls.find((x) => x.key === key);
          return found ? ls.map((x) => (x.key === key ? { ...x, qty: x.qty + l.qty } : x)) : [...ls, { ...l, key }];
        });
      },
      setQty: (key, qty) => setLines((ls) => (qty <= 0 ? ls.filter((x) => x.key !== key) : ls.map((x) => (x.key === key ? { ...x, qty } : x)))),
      clear: () => setLines([]),
      ready,
      replace: (ls) => setLines(ls.map((l) => ({ ...l, key: JSON.stringify(l.pick) }))),
      subtotalCents,
      delivery,
      totalCents: subtotalCents + fee,
      count: lines.reduce((t, l) => t + l.qty, 0),
      place: (o, clearLines = true) => { setPlaced(o); if (clearLines) setLines([]); },
    };
  }, [store, offers, online, bands, settings, lines, mode, address, addressDraft, placed, ready]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart fora do CartProvider");
  return c;
}
