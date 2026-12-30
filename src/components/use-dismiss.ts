"use client";

import { useEffect, useRef, useState } from "react";

/** Painel suspenso: fecha com Esc (o foco volta ao botão), clique fora ou foco saindo dele. */
export function useDismiss() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const out = (e: Event) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", esc);
    document.addEventListener("mousedown", out);
    document.addEventListener("focusin", out);
    return () => {
      document.removeEventListener("keydown", esc);
      document.removeEventListener("mousedown", out);
      document.removeEventListener("focusin", out);
    };
  }, [open]);

  return { open, setOpen, box, trigger };
}
