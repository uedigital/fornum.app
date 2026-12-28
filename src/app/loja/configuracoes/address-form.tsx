"use client";

import { useState, useTransition } from "react";
import type { StoreAddress } from "@/lib/data/flags";
import { salvarEndereco } from "./mode-actions";

const EMPTY: StoreAddress = { street: "", number: "", complement: "", district: "", city: "", state: "", cep: "" };
const cepMask = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export function AddressForm({ initial, located }: { initial: StoreAddress | null; located: string | null }) {
  const [a, setA] = useState<StoreAddress>(initial ?? EMPTY);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [pending, start] = useTransition();
  const set = (k: keyof StoreAddress) => (e: React.ChangeEvent<HTMLInputElement>) => setA({ ...a, [k]: k === "cep" ? cepMask(e.target.value) : e.target.value });
  return (
    <form
      className="address-form"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg({});
        start(async () => {
          const r = await salvarEndereco(a);
          setMsg(r.erro ? { erro: r.erro } : { ok: r.aviso ?? "Endereço salvo e localizado no mapa." });
        });
      }}
    >
      <p className="muted">Aparece para o cliente na retirada e é o ponto de saída das rotas de entrega.{located ? ` No mapa: ${located}.` : ""}</p>
      <div className="address-grid">
        <label className="field a-street"><span>Rua</span><input className="input" value={a.street} onChange={set("street")} autoComplete="address-line1" required /></label>
        <label className="field a-number"><span>Número</span><input className="input" value={a.number} onChange={set("number")} inputMode="numeric" required /></label>
        <label className="field a-compl"><span>Complemento</span><input className="input" value={a.complement} onChange={set("complement")} placeholder="Opcional" /></label>
        <label className="field a-district"><span>Bairro</span><input className="input" value={a.district} onChange={set("district")} required /></label>
        <label className="field a-city"><span>Cidade</span><input className="input" value={a.city} onChange={set("city")} autoComplete="address-level2" required /></label>
        <label className="field a-state"><span>Estado</span><input className="input" value={a.state} onChange={(e) => setA({ ...a, state: e.target.value.toUpperCase().slice(0, 2) })} placeholder="RS" required /></label>
        <label className="field a-cep"><span>CEP</span><input className="input" value={a.cep} onChange={set("cep")} inputMode="numeric" placeholder="00000-000" required /></label>
      </div>
      {msg.erro && <p className="notice notice--alert" role="alert">{msg.erro}</p>}
      {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      <button className="btn btn--primary" disabled={pending}>{pending ? "Salvando…" : "Salvar endereço"}</button>
    </form>
  );
}
