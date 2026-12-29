import { Suspense } from "react";
import type { Metadata } from "next";
import { Checkout } from "./checkout";

export const metadata: Metadata = { title: "Finalizar pedido", robots: { index: false, follow: false } };

export default function PagamentoPage() {
  return (
    <Suspense fallback={<p className="cx-loading">Carregando…</p>}>
      <Checkout />
    </Suspense>
  );
}
