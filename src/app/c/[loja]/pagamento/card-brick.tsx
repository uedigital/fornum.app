"use client";

import { useEffect, useMemo, useState } from "react";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import { money } from "@/lib/money";
import { MP_PUBLIC_KEY } from "@/lib/payments/client";

// este arquivo só carrega no navegador (import dinâmico sem SSR)
initMercadoPago(MP_PUBLIC_KEY, { locale: "pt-BR" });

/** Cor de um token do Fornum, para o formulário do Mercado Pago seguir a marca. */
function token(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export interface CardSubmit {
  token: string;
  payment_method_id: string;
  installments: number;
  transaction_amount: number;
  payer: { email?: string; identification?: { type: string; number: string } };
  tipo?: string;
}

/**
 * Formulário de cartão do Mercado Pago (Card Payment Brick).
 * Os dados do cartão vão direto para o Mercado Pago; o Fornum só recebe um token.
 */
export default function CardBrick({ totalCents, email, onPay }: { totalCents: number; email?: string; onPay: (data: CardSubmit) => Promise<void> }) {
  const [ready, setReady] = useState(false);
  const [stuck, setStuck] = useState(false);
  // bloqueador de anúncios ou rede ruim podem impedir o script do Mercado Pago
  useEffect(() => {
    if (ready) return;
    const id = window.setTimeout(() => setStuck(true), 10000);
    return () => window.clearTimeout(id);
  }, [ready]);
  const customization = useMemo(
    () => ({
      paymentMethods: { maxInstallments: 1, types: { included: ["credit_card" as const] } },
      visual: {
        hideFormTitle: true,
        texts: { formSubmit: `Pagar ${money(totalCents)}` },
        style: {
          theme: "default" as const,
          customVariables: {
            baseColor: token("--accent", "#9C3D1E"),
            textPrimaryColor: token("--ink", "#221C19"),
            textSecondaryColor: token("--muted", "#6B605A"),
            formBackgroundColor: token("--surface", "#FFFFFF"),
            inputBackgroundColor: token("--surface", "#FFFFFF"),
            borderRadiusMedium: "8px",
            borderRadiusLarge: "10px",
            fontSizeMedium: "16px",
          },
        },
      },
    }),
    [totalCents],
  );
  return (
    <div className="cx-brick-live" aria-busy={!ready}>
      {!ready && !stuck && <span className="muted">Carregando o formulário do Mercado Pago…</span>}
      {!ready && stuck && (
        <p className="cx-alert" role="alert">
          O formulário do cartão não abriu. Recarregue a página, desative o bloqueador de anúncios ou pague com Pix ou na entrega.
        </p>
      )}
      <CardPayment
        locale="pt-BR"
        initialization={{ amount: totalCents / 100, payer: email ? { email } : undefined }}
        customization={customization}
        onReady={() => setReady(true)}
        onError={(e) => console.error("[mercadopago brick]", e)}
        onSubmit={(formData, additional) => onPay({ ...formData, tipo: additional?.paymentTypeId ?? "credit_card" })}
      />
    </div>
  );
}
