import { Suspense } from "react";
import type { Metadata } from "next";
import { OrderStatus } from "./status";

export const metadata: Metadata = { title: "Pedido confirmado", robots: { index: false, follow: false } };

export default function PedidoPage({ params }: PageProps<"/c/[loja]/pedido/[codigo]">) {
  return (
    <Suspense fallback={<p className="cx-loading">Carregando o pedido…</p>}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return <OrderStatus code={decodeURIComponent(codigo)} />;
}
