import { Suspense } from "react";
import type { Metadata } from "next";
import { getCourierShift } from "@/lib/data";
import { ShiftTable } from "./shift-table";
import { TeamPanel } from "./team-panel";

export const metadata: Metadata = { title: "Motoboys" };

export default async function MotoboysPage() {
  const { rule, couriers, shift, locations, storeLocation } = await getCourierShift();
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Pagamento dos motoboys</h1>
          <p>
            No fechamento do turno, cada motoboy recebe a diária mais o repasse de cada entrega, ou o mínimo garantido se a soma
            ficar abaixo. O dinheiro que ele recebeu nas entregas entra no acerto.
          </p>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando o turno…</p>}>
        <ShiftTable rule={rule} couriers={couriers} shift={shift} />
      </Suspense>
      <TeamPanel couriers={couriers} locations={locations} storeLocation={storeLocation} />
    </main>
  );
}
