import type { Metadata } from "next";
import { getDining } from "@/lib/data";
import { DiningRoom } from "./dining-room";

export const metadata: Metadata = { title: "Mesas" };

export default async function MesasPage() {
  const data = await getDining();
  return (
    <main className="page">
      <DiningRoom {...data} />
    </main>
  );
}
