"use client";

import { useEffect, useRef, useState } from "react";
import { TURNSTILE_SITE_KEY } from "@/lib/turnstile";

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | null = null;

/** Carrega o script da Cloudflare uma vez só, mesmo trocando de tela sem recarregar. */
function loadApi(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Caixa "não sou robô" da Cloudflare. Dentro de um <form>, ela cria o campo
 * cf-turnstile-response que o servidor confere. Sem chave, não aparece.
 * Cada código vale uma tentativa: mude `resetKey` depois de cada envio
 * (o estado do formulário) para a caixa gerar um código novo.
 */
export function Turnstile({ resetKey }: { resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let gone = false;
    loadApi()
      .then((api) => {
        if (gone || !box.current) return;
        id.current = api.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          language: "pt-br",
          theme: "light",
          size: "flexible",
          // o código vence em 5 minutos; com a tela parada, gera outro sozinho
          "refresh-expired": "auto",
          "error-callback": () => setFailed(true),
          callback: () => setFailed(false),
        });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = null;
    };
  }, []);

  // depois de cada envio o código já foi usado: pede um novo
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (id.current) window.turnstile?.reset(id.current);
  }, [resetKey]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div className="turnstile">
      <div ref={box} />
      {failed && (
        <p className="field-hint" role="alert">
          A verificação da Cloudflare não carregou. Recarregue a página; se continuar, desative o bloqueador de anúncios para este site.
        </p>
      )}
    </div>
  );
}
