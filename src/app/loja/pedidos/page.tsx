import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentStore, getDelivery, getDining, getMenu, getShiftBoard } from "@/lib/data";
import { Board } from "./board";

export const metadata: Metadata = { title: "Pedidos" };

async function Loaded() {
  const [store, board, menu, delivery, dining] = await Promise.all([getCurrentStore(), getShiftBoard(), getMenu(), getDelivery(), getDining()]);
  return (
    <Board
      initial={board}
      products={menu.products}
      menu={menu}
      bands={delivery.bands}
      settings={delivery.settings}
      whatsapp={store.whatsapp}
      store={store}
      dining={dining.settings}
    />
  );
}

export default function PedidosPage() {
  return (
    <Suspense fallback={<main className="loading">Carregando pedidos…</main>}>
      <Loaded />
    </Suspense>
  );
}
