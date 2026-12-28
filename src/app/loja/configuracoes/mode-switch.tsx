"use client";

import { useState, useTransition } from "react";
import { mudarModo } from "./mode-actions";

export function ModeSwitch({ demo }: { demo: boolean }) {
  const [on, setOn] = useState(demo);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="ops-mode">
      <p>
        {on
          ? "Os pedidos, conversas, clientes e mesas de exemplo aparecem junto com os reais. Bom para treinar a equipe."
          : "Só pedidos reais. O gestor, a cozinha, os clientes e as mesas mostram apenas o que entrou pelo cardápio e pelo salão, e o relógio é o de Brasília."}
      </p>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className="switch"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const r = await mudarModo(!on);
              setOn(r.demo);
            } catch {
              setError("Não foi possível mudar. Entre de novo e tente outra vez.");
            }
          })
        }
      >
        <span className="switch-track"><span className="switch-knob" /></span>
        Mostrar pedidos de exemplo
      </button>
      {error && <p className="notice notice--alert" role="alert">{error}</p>}
    </div>
  );
}
