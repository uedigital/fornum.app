"use client";

import { useState, useTransition } from "react";
import { salvarOrigem } from "./actions";

/** Endereço da loja: de onde o Google calcula a rota até cada cliente. */
export function OriginForm({ current, mapsOn, canEdit }: { current: string | null; mapsOn: boolean; canEdit: boolean }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(current);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="panel origin" aria-labelledby="origem">
      <h2 id="origem">Ponto de saída das entregas</h2>
      {!mapsOn ? (
        <p className="notice notice--alert">O cálculo de distância está desligado: falta a chave do Google Maps na Vercel. Enquanto isso, o cardápio não aceita entrega, só retirada.</p>
      ) : saved ? (
        <p>A rota até cada cliente sai de <strong>{saved}</strong>.</p>
      ) : (
        <p className="notice notice--alert">Falta o endereço da loja. Sem ele, o cardápio não aceita entrega, só retirada.</p>
      )}
      {canEdit && mapsOn && (
        <form
          className="origin-form"
          onSubmit={(e) => {
            e.preventDefault();
            setErro(null);
            start(async () => {
              const r = await salvarOrigem(text);
              if (r.erro) return setErro(r.erro);
              setSaved(r.formatted ?? null);
              setText("");
            });
          }}
        >
          <label className="field">
            <span>{saved ? "Trocar o endereço da loja" : "Endereço da loja"}</span>
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Rua, número, bairro, cidade e CEP" required />
          </label>
          <button className="btn btn--primary" disabled={pending}>{pending ? "Procurando no mapa…" : "Salvar endereço"}</button>
          {erro && <p className="notice notice--alert" role="alert">{erro}</p>}
        </form>
      )}
    </section>
  );
}
