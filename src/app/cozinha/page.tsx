import type { Metadata, Viewport } from "next";
import { getDining, getShiftBoard } from "@/lib/data";
import { Kds } from "./kds";
import "./kds.css";

export const metadata: Metadata = { title: "Cozinha" };
export const viewport: Viewport = { themeColor: "#221C19" };

export default async function CozinhaPage() {
  const [board, dining] = await Promise.all([getShiftBoard(), getDining()]);
  return <Kds initialOrders={board.orders} initialNow={board.nowMin} dining={dining.settings} />;
}
