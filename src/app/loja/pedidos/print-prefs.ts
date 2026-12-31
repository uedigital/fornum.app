// Impressão neste computador: preferência e pedidos já impressos ficam só neste navegador.
import { useSyncExternalStore } from "react";

export interface PrintPrefs { auto: boolean; vias: number }

const KEY = "fornum-impressao";
const OFF: PrintPrefs = { auto: false, vias: 1 };
const KEEP_MS = 2 * 24 * 60 * 60_000;

const raw = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };

function parse(text: string): PrintPrefs {
  try {
    const p = JSON.parse(text) as Partial<PrintPrefs>;
    return { auto: p.auto === true, vias: [1, 2, 3].includes(p.vias!) ? p.vias! : 1 };
  } catch { return OFF; }
}

export const readPrintPrefs = () => parse(raw());

export function writePrintPrefs(p: PrintPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sem armazenamento */ }
  window.dispatchEvent(new Event(KEY));
}

function subscribe(cb: () => void) {
  window.addEventListener(KEY, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(KEY, cb); window.removeEventListener("storage", cb); };
}

export const usePrintPrefs = () => parse(useSyncExternalStore(subscribe, raw, () => ""));

/** Marca o pedido como impresso automaticamente. Falso se já tinha sido (guarda por 2 dias). */
export function claimPrint(store: string, code: string): boolean {
  try {
    const key = `fornum-impressos:${store}`;
    const all = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, number>;
    const now = Date.now();
    const kept = Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < KEEP_MS));
    if (kept[code]) return false;
    localStorage.setItem(key, JSON.stringify({ ...kept, [code]: now }));
  } catch { /* sem armazenamento: o quadro ainda não repete na mesma sessão */ }
  return true;
}
