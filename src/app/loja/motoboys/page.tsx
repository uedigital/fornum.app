import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCourierShift, getCurrentStore } from "@/lib/data";
import { lastChecks } from "@/lib/data/courier-checks";
import { getRole } from "@/lib/role-header";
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
      <Suspense fallback={<p className="muted">Carregando a equipe…</p>}>
        <Team couriers={couriers} locations={locations} storeLocation={storeLocation} />
      </Suspense>
    </main>
  );
}

/** Só o Administrador remove motoboy. A última conferência de cada um vem do banco. */
async function Team(props: Omit<Parameters<typeof TeamPanel>[0], "canRemove" | "checks">) {
  await connection();
  const [role, store] = await Promise.all([getRole(), getCurrentStore()]);
  const checks = await lastChecks(store.slug);
  return <TeamPanel {...props} canRemove={role === "admin"} checks={checks} />;
}
