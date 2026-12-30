"use client";

import { useSyncExternalStore } from "react";

/** Diferença entre o relógio do servidor e o do aparelho, atualizada a cada busca de pedidos. */
let skew = 0;
export const setServerNow = (iso?: string) => {
  if (iso) skew = Date.parse(iso) - Date.now();
};

const every30s = (tick: () => void) => {
  const id = window.setInterval(tick, 30_000);
  return () => window.clearInterval(id);
};

/** Contagem do "pronto automático" de um pedido do iFood em preparo. */
export function AutoReady({ at, className }: { at: string; className?: string }) {
  const left = useSyncExternalStore(every30s, () => Math.ceil((Date.parse(at) - Date.now() - skew) / 60_000), () => null);
  if (left === null) return null;
  return <span className={className}>{left > 0 ? `Pronto automático em ${left} min` : "Pronto automático em instantes"}</span>;
}
