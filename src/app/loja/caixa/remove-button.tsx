"use client";

import { useState, useTransition } from "react";
import { apagar } from "./actions";

export function RemoveEntry({ id }: { id: string }) {
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  if (!ask) return <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsk(true)}>Apagar</button>;
  return (
    <span className="inline-confirm">
      <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={() => start(async () => void (await apagar(id)))}>Apagar mesmo</button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsk(false)}>Não</button>
    </span>
  );
}
