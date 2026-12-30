"use client";

import { useState } from "react";
import { IconCheck, IconCopy } from "@/components/icons";
import { BrandMark, type BrandName } from "./brand-mark";

export type CardState = "ok" | "falta" | "breve" | "vencida";
const STATE: Record<CardState, { label: string; cls: string }> = {
  ok: { label: "Conectado", cls: "tag--ok" },
  falta: { label: "Falta configurar", cls: "" },
  breve: { label: "Em breve", cls: "tag--muted" },
  vencida: { label: "Reconectar", cls: "tag--alert" },
};

/** Cartão de uma integração: nome e estado no topo. */
export function Card({ title, state, brands, children }: { title: string; state: CardState; brands?: BrandName[]; children: React.ReactNode }) {
  return (
    <article className="int-card">
      <div className="int-card-head">
        <div className="int-card-title">
          {brands?.map((b) => <BrandMark key={b} name={b} />)}
          <h3>{title}</h3>
        </div>
        <span className={`tag ${STATE[state].cls}`}>{STATE[state].label}</span>
      </div>
      {children}
    </article>
  );
}

export function CopyButton({ text, what, label = "Copiar", className = "btn btn--sm" }: { text: string; what: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch { /* sem permissão: o texto segue visível */ }
  };
  return (
    <button type="button" className={className} onClick={copy} aria-label={`${label} ${what}`}>
      {done ? <IconCheck size={14} /> : <IconCopy size={14} />}
      {done ? "Copiado" : label}
    </button>
  );
}
