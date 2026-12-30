"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { optInText } from "@/lib/consent";
import { useCart } from "./cart";

/** Cadastro do cliente no Fornum. Vale para todas as pizzarias neste aparelho. */
export interface Customer {
  firstName: string;
  lastName: string;
  /** Só números, com DDD. */
  phone: string;
  email: string;
  /** aceitou receber promoções da loja (caixa desmarcada por padrão) */
  marketingOptIn: boolean;
}

const KEY = "fornum:cliente";

interface Ctx {
  customer: Customer | null;
  /** true depois de ler o cadastro salvo no aparelho */
  ready: boolean;
  storeName: string;
  save: (c: Customer) => void;
}
const CustomerCtx = createContext<Ctx | null>(null);

export function useCustomer() {
  const c = useContext(CustomerCtx);
  if (!c) throw new Error("useCustomer fora do CustomerGate");
  return c;
}

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** (51) 98907-0983 */
export function formatPhone(digits: string) {
  const d = onlyDigits(digits).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  const cut = rest.length > 8 ? 5 : 4;
  return rest.length <= cut ? `(${ddd}) ${rest}` : `(${ddd}) ${rest.slice(0, cut)}-${rest.slice(cut)}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function errorsOf(c: Customer) {
  const e: Partial<Record<keyof Customer, string>> = {};
  if (c.firstName.trim().length < 2) e.firstName = "Informe seu nome.";
  if (c.lastName.trim().length < 2) e.lastName = "Informe seu sobrenome.";
  const d = onlyDigits(c.phone);
  if (d.length < 10 || d.length > 11) e.phone = "Informe o WhatsApp com DDD, por exemplo (51) 99999-0000.";
  if (!EMAIL.test(c.email.trim())) e.email = "Informe um e-mail válido, por exemplo nome@gmail.com.";
  return e;
}

/** Guarda o cadastro neste aparelho. O cardápio é livre; o cadastro só é pedido para fechar o pedido. */
/** Manda o cadastro para a base de clientes da loja. Se falhar, tenta de novo na próxima visita. */
async function syncToStore(storeSlug: string, c: Customer) {
  try {
    const res = await fetch("/api/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, ...c }) });
    return res.ok;
  } catch {
    return false;
  }
}

export function CustomerProvider({ storeSlug, storeName, children }: { storeSlug: string; storeName: string; children: React.ReactNode }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = { marketingOptIn: false, ...JSON.parse(raw) } as Customer;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- cadastro salvo no aparelho, lido depois da hidratação
        setCustomer(saved);
        // cadastro que ainda não chegou à base desta loja
        if (localStorage.getItem(`${KEY}:${storeSlug}`) !== "ok") void syncToStore(storeSlug, saved).then((ok) => ok && localStorage.setItem(`${KEY}:${storeSlug}`, "ok"));
      }
    } catch {
      /* sem armazenamento: pede o cadastro no checkout */
    }
    setReady(true);
  }, [storeSlug]);

  const save = (c: Customer) => {
    const clean = { firstName: c.firstName.trim(), lastName: c.lastName.trim(), phone: onlyDigits(c.phone), email: c.email.trim().toLowerCase(), marketingOptIn: c.marketingOptIn };
    try {
      localStorage.setItem(KEY, JSON.stringify(clean));
      localStorage.removeItem(`${KEY}:${storeSlug}`);
    } catch {
      /* fica só nesta visita */
    }
    setCustomer(clean);
    void syncToStore(storeSlug, clean).then((ok) => {
      try {
        if (ok) localStorage.setItem(`${KEY}:${storeSlug}`, "ok");
      } catch {
        /* sem armazenamento */
      }
    });
  };

  return <CustomerCtx.Provider value={{ customer, ready, save, storeName }}>{children}</CustomerCtx.Provider>;
}

export function CustomerForm({ initial, submitLabel, onSave, onCancel }: { initial?: Customer; submitLabel: string; onSave: (c: Customer) => void; onCancel?: () => void }) {
  const { online } = useCart();
  const { storeName } = useCustomer();
  const [c, setC] = useState<Customer>(initial ? { ...initial, phone: formatPhone(initial.phone) } : { firstName: "", lastName: "", phone: "", email: "", marketingOptIn: false });
  const [tried, setTried] = useState(false);
  const errs = errorsOf(c);
  const show = (k: "firstName" | "lastName" | "phone" | "email") => (tried ? errs[k] : undefined);
  const set = (k: "firstName" | "lastName" | "phone" | "email") => (e: React.ChangeEvent<HTMLInputElement>) => setC((v) => ({ ...v, [k]: k === "phone" ? formatPhone(e.target.value) : e.target.value }));

  return (
    <form
      className="cx-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(errs).length === 0) onSave(c);
      }}
    >
      <div className="cx-form-row">
        <Field id="firstName" label="Nome" autoComplete="given-name" value={c.firstName} onChange={set("firstName")} error={show("firstName")} />
        <Field id="lastName" label="Sobrenome" autoComplete="family-name" value={c.lastName} onChange={set("lastName")} error={show("lastName")} />
      </div>
      <Field id="phone" label="WhatsApp" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(51) 99999-0000" value={c.phone} onChange={set("phone")} error={show("phone")} hint="Os 4 últimos números viram o código de entrega." />
      <Field id="email" label="E-mail" type="email" inputMode="email" autoComplete="email" placeholder="nome@gmail.com" value={c.email} onChange={set("email")} error={show("email")} hint={online ? "O comprovante do Pix ou do cartão chega aqui." : undefined} />
      <label className="cx-check">
        <input type="checkbox" checked={c.marketingOptIn} onChange={(e) => setC((v) => ({ ...v, marketingOptIn: e.target.checked }))} />
        <span>{optInText(storeName)}</span>
      </label>
      <p className="cx-terms">
        Ao continuar, você concorda com os <a href="/termos" target="_blank" rel="noreferrer">termos de uso</a> e a <a href="/privacidade" target="_blank" rel="noreferrer">política de privacidade</a>.
      </p>
      <button type="submit" className="cx-cta">{submitLabel}</button>
      {onCancel && <button type="button" className="cx-link cx-center" onClick={onCancel}>Cancelar</button>}
    </form>
  );
}

function Field({ id, label, error, hint, ...input }: { id: string; label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const fid = `cx-${id}`;
  return (
    <div className="cx-field">
      <label htmlFor={fid}>{label}</label>
      <input id={fid} name={id} required aria-invalid={error ? true : undefined} aria-describedby={`${fid}-msg`} {...input} />
      {error ? <small id={`${fid}-msg`} className="cx-err">{error}</small> : hint ? <small id={`${fid}-msg`}>{hint}</small> : null}
    </div>
  );
}
