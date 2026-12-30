"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function Resend({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function send() {
    setBusy(true);
    const r = await fetch("/api/configuracoes/leads", { method: "POST" }).then((x) => x.json()).catch(() => ({ erro: "Sem conexão." }));
    setMsg(r.erro ?? `${r.enviados} enviado(s), ${r.falhas} com falha.`);
    setBusy(false);
    router.refresh();
  }
  return (
    <p>
      <button type="button" className="btn btn--primary" disabled={disabled || busy} aria-busy={busy} onClick={send}>Reenviar ao CRM</button> <span role="status">{msg}</span>
    </p>
  );
}
