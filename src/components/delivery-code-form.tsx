"use client";

import { useState } from "react";
import { IconCheck } from "./icons";

const REASONS = ["Cliente não lembra o código", "Entregue a outra pessoa no endereço", "Cliente sem celular na hora"];

/**
 * Finalizar entrega com o código do cliente (4 últimos números do celular), como no iFood e na 99Food.
 * Sem o código, finaliza só com justificativa, que fica registrada no pedido.
 */
export function DeliveryCodeForm({
  expected,
  verify,
  onDone,
  compact,
  allowWithout = true,
  help = "Os 4 últimos números do celular do cliente.",
  maxDigits = 4,
  label = "Código de entrega",
}: {
  /** nos marketplaces diz de quem é o código, para ninguém digitar o final do telefone */
  label?: string;
  /** 99Food: o código de entrega é dela e pode não ter 4 números */
  maxDigits?: number;
  help?: string;
  /** código conhecido na tela (pedidos de exemplo); sem ele, `verify` confere no servidor */
  expected?: string | null;
  /** confere no servidor; devolve a mensagem de erro ou null */
  verify?: (how: { code?: string; reason?: string }) => Promise<string | null>;
  onDone: (how: { code: boolean; reason?: string }) => void;
  compact?: boolean;
  allowWithout?: boolean;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [without, setWithout] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [busy, setBusy] = useState(false);
  const id = `cod-${expected ?? "srv"}-${compact ? "c" : "f"}-${help.length}`;
  const run = async (how: { code?: string; reason?: string }) => {
    if (!verify) return onDone(how.code !== undefined ? { code: true } : { code: false, reason: how.reason });
    setBusy(true);
    const err = await verify(how).catch(() => "Sem conexão. Tente de novo.");
    setBusy(false);
    if (err) return setError(err);
    onDone(how.code !== undefined ? { code: true } : { code: false, reason: how.reason });
  };

  if (without)
    return (
      <div className={`code-form${compact ? " code-form--compact" : ""}`}>
        <label className="field">
          <span>Por que finalizar sem o código?</span>
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <div className="code-actions">
          <button type="button" className="btn btn--sm" onClick={() => setWithout(false)}>Voltar</button>
          <button type="button" className="btn btn--sm btn--strong" disabled={busy} onClick={() => void run({ reason })}>Finalizar com justificativa</button>
        </div>
        <small className={error ? "field-error" : "muted"}>{error ?? "Fica registrado no pedido e aparece para a loja."}</small>
      </div>
    );

  return (
    <form
      className={`code-form${compact ? " code-form--compact" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length < 4) return setError("O código tem pelo menos 4 números.");
        if (!verify && code !== expected) return setError("Código não confere. Peça de novo ao cliente.");
        void run({ code });
      }}
    >
      <label className="field" htmlFor={id}>
        <span>{label}</span>
      </label>
      <div className="code-row">
        <input
          id={id}
          className="input code-input num"
          inputMode="numeric"
          autoComplete="off"
          maxLength={maxDigits}
          placeholder="0000"
          value={code}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, "").slice(0, maxDigits));
            setError(null);
          }}
        />
        <button type="submit" className="btn btn--sm btn--strong" disabled={code.length < 4 || busy}>
          <IconCheck size={14} /> {busy ? "Conferindo…" : "Finalizar"}
        </button>
      </div>
      <small id={`${id}-help`} className={error ? "field-error" : "muted"}>
        {error ?? help}
      </small>
      {allowWithout && (
        <button type="button" className="link-btn" onClick={() => setWithout(true)}>Cliente sem o código?</button>
      )}
    </form>
  );
}
