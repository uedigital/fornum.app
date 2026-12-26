"use client";

import { useState } from "react";
import { centsToInput, parseCents } from "@/lib/money";

export function MoneyField({ label, cents, onChange, hideLabel }: { label: string; cents: number; onChange: (c: number) => void; hideLabel?: boolean }) {
  const [text, setText] = useState(centsToInput(cents));
  const [bad, setBad] = useState(false);
  return (
    <label className="field">
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      <span className="input-money">
        <span>R$</span>
        <input
          className="input"
          inputMode="decimal"
          value={text}
          aria-invalid={bad || undefined}
          onChange={(e) => {
            setText(e.target.value);
            const c = parseCents(e.target.value);
            setBad(c === null || c < 0);
            if (c !== null && c >= 0) onChange(c);
          }}
          onBlur={() => !bad && setText(centsToInput(parseCents(text) ?? 0))}
        />
      </span>
    </label>
  );
}
