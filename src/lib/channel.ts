"use client";
/**
 * Avisos entre as telas da loja abertas no mesmo navegador (gestor de pedidos, cozinha, mesas).
 * Só para o protótipo: no sistema real, quem avisa é o Supabase Realtime, e funciona entre aparelhos diferentes
 * (o tablet da cozinha, o computador do balcão e o celular do garçom).
 */
import type { Order } from "./types";

export type LojaMsg =
  | { kind: "snapshot"; orders: Order[]; now: number }
  | { kind: "hello" }
  | { kind: "bump"; id: string }
  | { kind: "recall"; id: string }
  | { kind: "newOrder"; order: Order };

export function openChannel(onMsg: (m: LojaMsg) => void): { post: (m: LojaMsg) => void; close: () => void } {
  if (typeof BroadcastChannel === "undefined") return { post: () => {}, close: () => {} };
  const ch = new BroadcastChannel("fornum-loja");
  ch.onmessage = (e) => onMsg(e.data as LojaMsg);
  return { post: (m) => ch.postMessage(m), close: () => ch.close() };
}
