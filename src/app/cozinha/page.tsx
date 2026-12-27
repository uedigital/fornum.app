import type { Metadata, Viewport } from "next";
import { getShiftBoard } from "@/lib/data";
import { Kds } from "./kds";
import "./kds.css";

export const metadata: Metadata = { title: "Cozinha" };
export const viewport: Viewport = { themeColor: "#221C19" };

export default async function CozinhaPage() {
  const board = await getShiftBoard();
  return <Kds initialOrders={board.orders} initialNow={board.nowMin} />;
}
