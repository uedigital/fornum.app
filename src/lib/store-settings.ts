"use client";
/**
 * Configurações da loja que várias telas usam (consumo local, mesas, taxa de serviço).
 * No protótipo ficam no navegador (localStorage); no sistema real, na tabela dining_settings da loja.
 */
import { useEffect, useState } from "react";
import type { DiningSettings } from "./types";

const KEY = "fornum:dining";
const EVT = "fornum:dining-changed";
export const MAX_TABLES = 999;

function read(fallback: DiningSettings): DiningSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<DiningSettings>) } : fallback;
  } catch {
    return fallback;
  }
}

export function useDiningSettings(initial: DiningSettings): [DiningSettings, (s: DiningSettings) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const sync = () => setValue(read(initial));
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [initial]);
  const save = (s: DiningSettings) => {
    setValue(s);
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
    window.dispatchEvent(new Event(EVT));
  };
  return [value, save];
}
