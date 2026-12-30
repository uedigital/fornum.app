import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Account } from "@/components/account";
import { getCurrentStore, getDiningSettings, getShiftBoard } from "@/lib/data";
import { getRole } from "@/lib/role-header";
import { Kds } from "./kds";
import "./kds.css";

export const metadata: Metadata = { title: "Cozinha" };
export const viewport: Viewport = { themeColor: "#3E1C13" };

type Props = Omit<React.ComponentProps<typeof Kds>, "account" | "canBack">;

/** Quem é Cozinha não volta para o gestor: só vê o KDS. */
async function Loaded() {
  const [board, dining, store, role] = await Promise.all([getShiftBoard(), getDiningSettings(), getCurrentStore(), getRole()]);
  const p: Props = { initialOrders: board.orders, initialNow: board.nowMin, dining, storeSlug: store.slug };
  return <Kds {...p} canBack={role !== "cozinha"} account={<Account dark />} />;
}

export default function CozinhaPage() {
  return (
    <Suspense fallback={<main className="loading">Carregando a cozinha…</main>}>
      <Loaded />
    </Suspense>
  );
}
