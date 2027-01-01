"use client";

// Formulário da página de vendas. No computador é a coluna fixa ao lado das seções (da 2ª dobra em diante);
// no celular abre em tela cheia pelo botão do rodapé ou por qualquer link com data-abrir.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { captureUtm, readUtm, trackLead } from "@/lib/track";
import { CONSENT_TEXT, PEDIDOS_MES, PLANOS, PLANOS_INTERESSE, GARANTIA, SISTEMAS, VAGAS, VENDAS_SLUG } from "@/lib/vendas";

const WHATS = (process.env.NEXT_PUBLIC_VENDAS_WHATSAPP ?? "").replace(/\D/g, "");

function mask(v: string) {
  let d = v.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d;
  const cut = d.length > 10 ? 7 : 6;
  return d.length <= cut ? `(${d.slice(0, 2)}) ${d.slice(2)}` : `(${d.slice(0, 2)}) ${d.slice(2, cut)}-${d.slice(cut)}`;
}

/** Tudo que fica atrás do formulário em tela cheia. */
const BEHIND = ".v-header, .v-hero, .v-content, .v-bar, .b-foot";

/** `id` no próprio formulário: no blog o link leva à coluna fixa sem tirar a pessoa do ponto da leitura. `barra` entra ao lado do botão do rodapé, no celular. */
export function LeadForm({ id, barra }: { id?: string; barra?: React.ReactNode } = {}) {
  const [open, setOpen] = useState(false);
  const [bar, setBar] = useState(false);
  const [state, setState] = useState<"form" | "enviando" | "ok">("form");
  const [error, setError] = useState("");
  const [whats, setWhats] = useState("");
  const [plano, setPlano] = useState("");
  const box = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const started = useRef(0);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    started.current = Date.now();
    captureUtm(VENDAS_SLUG);
    const phone = window.matchMedia("(max-width: 1023px)");
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest<HTMLElement>("[data-abrir]");
      if (!a) return;
      if (a.dataset.plano) setPlano(a.dataset.plano);
      if (phone.matches) {
        e.preventDefault();
        opener.current = a;
        setOpen(true);
      } else {
        // no computador a coluna já está na tela depois do hero: rola até lá e põe o cursor no nome
        setTimeout(() => box.current?.querySelector<HTMLInputElement>('input[name="nome"]')?.focus({ preventScroll: true }), 500);
      }
    };
    const widen = () => !phone.matches && setOpen(false);
    document.addEventListener("click", click);
    phone.addEventListener("change", widen);
    const hero = document.querySelector(".v-hero, .b-topo");
    const io = new IntersectionObserver(([e]) => setBar(e.intersectionRatio < 0.4), { threshold: [0, 0.4, 1] });
    if (hero) io.observe(hero);
    return () => {
      document.removeEventListener("click", click);
      phone.removeEventListener("change", widen);
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const behind = [...document.querySelectorAll<HTMLElement>(BEHIND)];
    behind.forEach((el) => (el.inert = true));
    document.documentElement.style.overflow = "hidden";
    box.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => {
      behind.forEach((el) => (el.inert = false));
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", esc);
      opener.current?.focus();
    };
  }, [open, close]);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    setState("enviando");
    try {
      const res = await fetch("/api/vendas/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(f),
          aceite: f.get("aceite") === "on",
          ms: Date.now() - started.current,
          utm: readUtm(VENDAS_SLUG),
          pagina: window.location.origin + window.location.pathname,
        }),
      });
      const body = (await res.json().catch(() => null)) as { erro?: string } | null;
      if (!res.ok) throw new Error(body?.erro ?? "Não conseguimos enviar. Tente de novo.");
      trackLead(VENDAS_SLUG);
      setState("ok");
      box.current?.focus({ preventScroll: true });
    } catch (err) {
      setError(err instanceof TypeError ? "Sem conexão. Confira a internet e tente de novo." : (err as Error).message);
      setState("form");
    }
  }

  return (
    <>
      <aside ref={box} id={id} tabIndex={-1} className={open ? "v-aside is-open" : "v-aside"} aria-labelledby="v-form-t" {...(open ? { role: "dialog", "aria-modal": true } : {})}>
        <div className="v-formbox">
          <button type="button" className="v-close" onClick={close}>Fechar</button>
          {state === "ok" ? (
            <div className="v-thanks" role="status">
              <span className="v-check" aria-hidden="true">✓</span>
              <h2 id="v-form-t">Recebemos seu contato</h2>
              <p>Próximo passo: vamos chamar você no WhatsApp para conhecer a sua loja e combinar a ativação.</p>
              {WHATS ? (
                <a className="v-btn" href={`https://wa.me/${WHATS}?text=${encodeURIComponent("Olá! Pedi o preço de lançamento do Fornum pelo site.")}`} target="_blank" rel="noreferrer">
                  Chamar no WhatsApp agora
                </a>
              ) : null}
            </div>
          ) : (
            <form onSubmit={send}>
              <h2 id="v-form-t">Quero o preço de lançamento</h2>
              <p className="v-formlead">A partir de R$ {PLANOS.essencial.lancamento} por mês, preço garantido por {GARANTIA} para os {VAGAS} primeiros clientes.</p>
              <div className="v-fields">
                <label className="v-f"><span>Nome *</span><input name="nome" required minLength={2} maxLength={80} autoComplete="name" /></label>
                <label className="v-f"><span>WhatsApp *</span><input name="whatsapp" required inputMode="tel" autoComplete="tel-national" placeholder="(51) 90000-0000" value={whats} onChange={(e) => setWhats(mask(e.target.value))} minLength={14} /></label>
                <label className="v-f"><span>E-mail</span><input name="email" type="email" maxLength={120} autoComplete="email" /></label>
                <label className="v-f"><span>Plano de interesse</span>
                  <select name="plano" value={plano} onChange={(e) => setPlano(e.target.value)}><option value="">Selecione</option>{PLANOS_INTERESSE.map((s) => <option key={s}>{s}</option>)}</select>
                </label>
                <label className="v-f"><span>Nome do restaurante</span><input name="restaurante" maxLength={120} autoComplete="organization" /></label>
                <label className="v-f"><span>Cidade</span><input name="cidade" maxLength={80} autoComplete="address-level2" /></label>
                <label className="v-f"><span>Sistema que usa hoje</span>
                  <select name="sistemaAtual" defaultValue=""><option value="">Selecione</option>{SISTEMAS.map((s) => <option key={s}>{s}</option>)}</select>
                </label>
                <label className="v-f"><span>Pedidos por mês</span>
                  <select name="pedidosMes" defaultValue=""><option value="">Selecione</option>{PEDIDOS_MES.map((s) => <option key={s}>{s}</option>)}</select>
                </label>
              </div>
              {/* campo isca: gente não vê, robô preenche */}
              <label className="v-hp" aria-hidden="true">Seu site<input name="site" tabIndex={-1} autoComplete="off" /></label>
              <label className="v-consent">
                <input type="checkbox" name="aceite" required />
                <span>{CONSENT_TEXT} <Link href="/privacidade" target="_blank" prefetch={false}>Política de privacidade</Link>.</span>
              </label>
              {error && <p className="v-error" role="alert">{error}</p>}
              <button type="submit" className="v-btn" disabled={state === "enviando"}>{state === "enviando" ? "Enviando…" : "Quero o preço de lançamento"}</button>
              <p className="v-fine">Sem cobrança agora. Nós chamamos você no WhatsApp.</p>
            </form>
          )}
        </div>
      </aside>
      <div className={bar && !open ? "v-bar is-on" : "v-bar"}>
        {barra}
        <a className="v-btn" href={`#${id ?? "inscricao"}`} data-abrir="">Quero o preço de lançamento</a>
      </div>
    </>
  );
}
