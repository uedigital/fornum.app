"use client";

import { useEffect, useRef, useState } from "react";
import { useCart } from "./cart";

/** Abre a sacola que o atendente montou (…?sacola=<id>) e avisa o que entrou e o que não entrou. */
export function SacolaWhatsApp() {
  const cart = useCart();
  const done = useRef(false);
  const [notice, setNotice] = useState<{ title: string; items: string[] } | null>(null);

  useEffect(() => {
    // espera a sacola salva na sessão voltar, para não ser sobrescrita por ela
    if (!cart.ready || done.current) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("sacola");
    if (!id) return;
    done.current = true;
    (async () => {
      try {
        const res = await fetch(`/api/sacola?loja=${encodeURIComponent(cart.store.slug)}&id=${encodeURIComponent(id)}`, { cache: "no-store" });
        const body = await res.json();
        if (!res.ok) throw new Error(body.erro);
        if (body.linhas.length) {
          cart.replace(body.linhas);
          if (body.modo) cart.setMode(body.modo);
        }
        const avisos: string[] = body.avisos;
        if (body.linhas.length && body.endereco) {
          // o link traz só o texto: a distância e a taxa são calculadas agora, pelo servidor
          cart.setAddress(null);
          cart.setAddressDraft(body.endereco);
          const r = await fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: cart.store.slug, endereco: body.endereco }) });
          const d = (await r.json().catch(() => ({}))) as { km?: number; endereco?: string; erro?: string };
          if (r.ok && typeof d.km === "number") cart.setAddress({ text: body.endereco, km: d.km, found: d.endereco });
          else avisos.push(`Confira o endereço de entrega. ${d.erro ?? ""}`.trim());
        }
        setNotice({ title: body.linhas.length ? "Sua sacola do WhatsApp está pronta" : "Os itens da sacola do WhatsApp não estão disponíveis", items: avisos });
        // recarregar a página não monta a sacola de novo por cima das mudanças do cliente
        url.searchParams.delete("sacola");
        window.history.replaceState(window.history.state, "", url);
      } catch (e) {
        setNotice({ title: e instanceof Error && e.message ? e.message : "Não conseguimos abrir a sacola do WhatsApp.", items: [] });
      }
    })();
  }, [cart]);

  if (!notice) return null;
  return (
    <div className="cx-bag-notice" role="status">
      <strong>{notice.title}</strong>
      {notice.items.map((t) => <span key={t}>{t}</span>)}
      <button type="button" className="cx-link" onClick={() => setNotice(null)}>Fechar aviso</button>
    </div>
  );
}
