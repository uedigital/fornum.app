import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Account } from "@/components/account";
import { getCurrentStore, getDining, getShiftBoard } from "@/lib/data";
import { getRole } from "@/lib/role-header";
import { Kds } from "./kds";
import "./kds.css";

export const metadata: Metadata = { title: "Cozinha" };
export const viewport: Viewport = { themeColor: "#221C19" };

type Props = Omit<React.ComponentProps<typeof Kds>, "account" | "canBack">;

/** Quem é Cozinha não volta para o gestor: só vê o KDS. */
async function WithRole(p: Props) {
  const role = await getRole();
  return <Kds {...p} canBack={role !== "cozinha"} account={<Account dark />} />;
}

export default async function CozinhaPage() {
  const [board, dining, store] = await Promise.all([getShiftBoard(), getDining(), getCurrentStore()]);
  const p: Props = { initialOrders: board.orders, initialNow: board.nowMin, dining: dining.settings, storeSlug: store.slug };
  return (
    <Suspense fallback={<Kds {...p} canBack={false} />}>
      <WithRole {...p} />
    </Suspense>
  );
}
