"use client";
/**
 * Formas de atendimento e salão, usadas por várias telas. A fonte é o banco (store_settings):
 * a tela começa com o valor do servidor e relê de tempos em tempos, para valer em todos os aparelhos.
 */
import { useEffect, useState } from "react";
import type { DiningSettings } from "./types";

const EVT = "fornum:dining-changed";
const EVERY_MS = 15_000;

/** Avisa as outras partes desta mesma aba (menu, cartões) logo depois de salvar. */
export const announceDining = (s: DiningSettings) => window.dispatchEvent(new CustomEvent(EVT, { detail: s }));

export function useDiningSettings(initial: DiningSettings): DiningSettings {
  const [value, setValue] = useState(initial);
  const key = JSON.stringify(initial);
  useEffect(() => {
    let stop = false;
    let last = 0;
    const apply = (s: DiningSettings) => !stop && setValue((v) => (JSON.stringify(v) === JSON.stringify(s) ? v : s));
    const pull = () => {
      if (document.hidden) return;
      const turn = ++last;
      fetch("/api/pedidos/atendimento", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        // resposta que chega depois de uma mais nova (ou de um salvar) é descartada
        .then((s: DiningSettings | null) => s && turn === last && apply(s))
        .catch(() => undefined);
    };
    const local = (e: Event) => {
      last++;
      apply((e as CustomEvent<DiningSettings>).detail);
    };
    apply(JSON.parse(key) as DiningSettings);
    pull();
    const id = window.setInterval(pull, EVERY_MS);
    window.addEventListener(EVT, local);
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      stop = true;
      window.clearInterval(id);
      window.removeEventListener(EVT, local);
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [key]);
  return value;
}
