import { Suspense } from "react";
import type { Metadata } from "next";
import { getDining } from "@/lib/data";
import { DiningRoom } from "./dining-room";

export const metadata: Metadata = { title: "Mesas" };

async function Loaded() {
  const data = await getDining();
  return <DiningRoom {...data} />;
}

export default function MesasPage() {
  return (
    <main className="page">
      <Suspense fallback={<p className="muted">Carregando as mesas…</p>}>
        <Loaded />
      </Suspense>
    </main>
  );
}
