"use client";

import { useState } from "react";

/** Campo de senha com botão de mostrar. */
export function PasswordInput({ id, name, autoComplete, describedBy, invalid }: { id: string; name: string; autoComplete: string; describedBy?: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} name={name} type={show ? "text" : "password"} className="input" autoComplete={autoComplete} required aria-describedby={describedBy} aria-invalid={invalid || undefined} />
      <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls={id}>
        {show ? "Ocultar" : "Mostrar"}
      </button>
    </div>
  );
}
