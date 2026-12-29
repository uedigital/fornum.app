import { Suspense } from "react";
import type { Metadata } from "next";
import { PixPay } from "./pix-pay";

export const metadata: Metadata = { title: "Pague com Pix", robots: { index: false, follow: false } };

export default function PixPage() {
  return (
    <Suspense fallback={<p className="cx-loading">Gerando o Pix…</p>}>
      <PixPay />
    </Suspense>
  );
}
