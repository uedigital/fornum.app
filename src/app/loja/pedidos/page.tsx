import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentStore, getDelivery, getMenu, getShiftBoard } from "@/lib/data";
import { Board } from "./board";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PedidosPage() {
  const [store, board, menu, delivery] = await Promise.all([getCurrentStore(), getShiftBoard(), getMenu(), getDelivery()]);
  return (
    <Suspense fallback={<main className="loading">Carregando pedidos…</main>}>
      <Board
        initial={board}
        products={menu.products}
        bands={delivery.bands}
        settings={delivery.settings}
        whatsapp={store.whatsapp}
        store={store}
      />
    </Suspense>
  );
}
