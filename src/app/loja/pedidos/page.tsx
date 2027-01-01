import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentStore, getDelivery, getDining, getMenu, getShiftBoard } from "@/lib/data";
import { storeClock } from "@/lib/data/schedule";
import { getAccount } from "@/lib/whatsapp/account";
import { waOn } from "@/lib/whatsapp/graph";
import { publicSub } from "@/lib/data/flags";
import { storeBase } from "@/lib/store-url";
import { Board } from "./board";
import { ComandaInfo } from "./comanda";

export const metadata: Metadata = { title: "Pedidos" };

async function Loaded() {
  const [store, board, menu, delivery, dining] = await Promise.all([getCurrentStore(), getShiftBoard(), getMenu(), getDelivery(), getDining()]);
  const clock = await storeClock(store.slug);
  const account = waOn() ? await getAccount(store.slug) : null;
  return (
    <ComandaInfo store={store.name} categories={menu.categories} products={menu.products}>
      <Board
        initial={board}
        products={menu.products}
        menu={menu}
        bands={delivery.bands}
        settings={delivery.settings}
        whatsapp={store.whatsapp}
        wa={{ enabled: waOn(), connected: !!account && account.status !== "desconectado" }}
        store={store}
        dining={dining.settings}
        clock={clock}
        storeUrl={storeBase(await publicSub(store.slug), "")}
      />
    </ComandaInfo>
  );
}

export default function PedidosPage() {
  return (
    <Suspense fallback={<main className="loading">Carregando pedidos…</main>}>
      <Loaded />
    </Suspense>
  );
}
