"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { IconAlert, IconCheck, IconCopy } from "@/components/icons";
import { money } from "@/lib/money";
import { useCart } from "../cart";
import { Back } from "../pagamento/checkout";
import { MadeWith } from "../made-with";
import { api, mpEnabled, payItems } from "@/lib/payments/client";
import { formatPhone, useCustomer } from "../customer";

// O Mercado Pago exige no mínimo 30 minutos para o Pix vencer.
const PIX_SECONDS = 30 * 60;
const POLL_MS = 4000;

interface LivePix {
  id: string;
  qrCode: string;
  qrBase64: string;
  createdAt: number;
}

export function PixPay() {
  const cart = useCart();
  const { customer, ready } = useCustomer();
  const router = useRouter();
  const expiredDemo = useSearchParams().get("estado") === "vencido";
  const [left, setLeft] = useState(expiredDemo ? 0 : PIX_SECONDS);
  const [copied, setCopied] = useState(false);
  const [round, setRound] = useState(0);
  const [live, setLive] = useState(mpEnabled && !expiredDemo);
  const [pix, setPix] = useState<LivePix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const slug = cart.store.slug;
  const o = cart.placed ?? (expiredDemo ? { code: "F-5012", method: "pix" as const, totalCents: 10999, address: null, etaMin: 60, placedAt: "19:41" } : null);
  const demoCode = useMemo(
    () => `00020126580014br.gov.bcb.pix0136exemplo-fornum-${o?.code ?? "pedido"}-${round}5204000053039865406${((o?.totalCents ?? 0) / 100).toFixed(2)}5802BR`,
    [o?.code, o?.totalCents, round],
  );
  const feeCents = cart.delivery?.ok ? cart.delivery.feeCents : 0;
  const lines = cart.lines;

  // Pede o Pix ao servidor do Fornum (uma vez por pedido e tentativa; a chave fica na sessão)
  useEffect(() => {
    if (!live || !o || !ready) return;
    const key = `fornum:pix:${o.code}:${round}`;
    let cancelled = false;
    const cached = (() => {
      try {
        const raw = sessionStorage.getItem(key);
        return raw ? (JSON.parse(raw) as LivePix) : null;
      } catch {
        return null;
      }
    })();
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Pix já gerado nesta sessão
      setPix(cached);
      setLeft(Math.max(0, PIX_SECONDS - Math.floor((Date.now() - cached.createdAt) / 1000)));
      return;
    }
    if (!customer) {
      setError("Faltam seus dados para gerar o Pix. Volte ao pagamento e preencha nome, WhatsApp e e-mail.");
      return;
    }
    if (lines.length === 0) {
      setError("A sacola deste pedido não está mais aqui. Volte ao cardápio e monte o pedido de novo.");
      return;
    }
    setError(null);
    setPix(null);
    api("/api/pagamentos/pix", {
      method: "POST",
      body: JSON.stringify({ loja: slug, pedido: o.code, tentativa: round, totalCents: o.totalCents, items: payItems(lines, feeCents), cliente: customer }),
    })
      .then((res) => {
        if (cancelled) return;
        if (!res) return setLive(false); // servidor sem credencial: volta ao modo demonstração
        if (!res.id || !res.pix) return setError("O Mercado Pago não gerou o Pix. Tente de novo ou troque a forma de pagamento.");
        const p = { id: res.id, qrCode: res.pix.qrCode, qrBase64: res.pix.qrBase64, createdAt: Date.now() };
        try {
          sessionStorage.setItem(key, JSON.stringify(p));
        } catch {
          /* sem sessão: gera de novo se recarregar */
        }
        setPix(p);
        setLeft(PIX_SECONDS);
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Não foi possível gerar o Pix."));
    return () => {
      cancelled = true;
    };
    // a sacola não muda nesta tela; o Pix depende só do pedido e da tentativa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, o?.code, round, ready]);

  // Confere o pagamento até cair, vencer ou ser recusado
  useEffect(() => {
    if (!live || !pix || !o || paid) return;
    const id = window.setInterval(async () => {
      try {
        const res = await api(`/api/pagamentos/${encodeURIComponent(pix.id)}?loja=${slug}&pedido=${o.code}`);
        if (!res) return;
        if (res.status === "aprovado") {
          setPaid(true);
          cart.clear();
          router.push(`/c/${slug}/pedido/${o.code}`);
        } else if (res.status === "vencido" || res.status === "recusado") setLeft(0);
      } catch {
        /* rede oscilou: tenta na próxima volta */
      }
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [live, pix, o, paid, slug, cart, router]);

  useEffect(() => {
    if (left <= 0 || (live && !pix)) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left, live, pix]);

  if (!o) {
    return (
      <main className="cx-page">
        <Back slug={slug} />
        <div className="cx-empty">
          <h1>Nenhum Pix em aberto</h1>
          <p>Monte o pedido no cardápio e escolha Pix no pagamento.</p>
          <Link className="cx-cta" href={`/c/${slug}`}>Ver o cardápio</Link>
        </div>
      </main>
    );
  }

  const code = live ? pix?.qrCode ?? "" : demoCode;
  const loading = live && !pix && !error;
  const expired = !loading && !error && left <= 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <main className="cx-page">
      <Back slug={slug} label="Voltar" />
      <h1 className="cx-title">{customer ? `${customer.firstName}, pague com Pix` : "Pague com Pix"}</h1>
      <section className="cx-card cx-pix">
        <span className="muted">Total do pedido</span>
        <strong className="cx-pix-total num">{money(o.totalCents)}</strong>
        {error ? (
          <div className="cx-alert" role="alert">
            <IconAlert size={16} />
            <span>{error}</span>
          </div>
        ) : loading ? (
          <span className="cx-timer" role="status">Gerando o Pix no Mercado Pago…</span>
        ) : expired ? (
          <div className="cx-alert" role="alert">
            <IconAlert size={16} />
            <span>O código venceu e o pedido não foi para a cozinha. Gere um novo Pix ou troque a forma de pagamento.</span>
          </div>
        ) : (
          <span className="cx-timer num" aria-live="off">O código vence em {mm}:{ss}</span>
        )}
        {!error && (
          <div className={`cx-qr${expired ? " cx-qr--off" : ""}${loading ? " cx-qr--loading" : ""}`}>
            {live ? (
              pix?.qrBase64 ? <img src={`data:image/png;base64,${pix.qrBase64}`} width={200} height={200} alt="QR code do Pix" /> : <span className="cx-qr-blank" aria-hidden="true" />
            ) : (
              <>
                <FakeQr seed={code} />
                <span>QR code de exemplo</span>
              </>
            )}
          </div>
        )}
        {!error && (
          <label className="cx-field" style={{ width: "100%" }}>
            <span>Pix copia e cola</span>
            <div className="cx-copy">
              <input readOnly value={code} disabled={expired || loading} />
              <button
                type="button"
                disabled={expired || loading}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>
          </label>
        )}
      </section>

      {expired || error ? (
        <button
          type="button"
          className="cx-cta"
          onClick={() => {
            setError(null);
            setRound((r) => r + 1);
            setLeft(PIX_SECONDS);
          }}
        >
          Gerar novo Pix
        </button>
      ) : (
        <>
          <ol className="cx-steps">
            <li>Abra o app do seu banco</li>
            <li>Escolha pagar com Pix</li>
            <li>Escaneie o QR code ou cole o código</li>
          </ol>
          <div className="cx-card cx-wait" role="status">
            <span className="cx-spinner" aria-hidden="true" />
            <span><strong>Aguardando o pagamento.</strong> Assim que o Mercado Pago confirmar, o pedido vai para a cozinha e a confirmação chega no seu WhatsApp{customer ? ` ${formatPhone(customer.phone)}` : ""}.</span>
          </div>
          {!live && (
            <button
              type="button"
              className="cx-demo"
              onClick={() => {
                cart.clear();
                router.push(`/c/${slug}/pedido/${o.code}`);
              }}
            >
              Simular Pix pago (só no protótipo)
            </button>
          )}
        </>
      )}
      <Link className="cx-link cx-center" href={`/c/${slug}/pagamento`}>Trocar forma de pagamento</Link>
      <MadeWith />
    </main>
  );
}

/** Desenho no formato de um QR code, gerado do texto. Não é um QR de verdade. */
function FakeQr({ seed }: { seed: string }) {
  const n = 25;
  let h = 2166136261;
  const cells: boolean[] = [];
  for (let i = 0; i < n * n; i++) {
    h ^= seed.charCodeAt(i % seed.length) + i;
    h = Math.imul(h, 16777619) >>> 0;
    cells.push((h & 7) < 3);
  }
  const finder = (x: number, y: number) => {
    const inBox = (cx: number, cy: number) => x >= cx && x < cx + 7 && y >= cy && y < cy + 7;
    for (const [cx, cy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      if (inBox(cx, cy)) {
        const dx = x - cx, dy = y - cy;
        return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  const rects = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const f = finder(x, y);
      if (f === 1 || (f === -1 && cells[y * n + x])) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
    }
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width="200" height="200" aria-hidden="true" shapeRendering="crispEdges">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="var(--white)" />
      <g fill="var(--carvao)">{rects}</g>
    </svg>
  );
}
