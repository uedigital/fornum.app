import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCourierShift, getCurrentStore } from "@/lib/data";
import { lastChecks } from "@/lib/data/courier-checks";
import { getRole } from "@/lib/role-header";
import { ShiftTable } from "./shift-table";
import { TeamPanel } from "./team-panel";
import { storeOrigin } from "@/lib/geo";
import { publicSub } from "@/lib/data/flags";
import { projectOrigin, storeBase } from "@/lib/store-url";

export const metadata: Metadata = { title: "Motoboys" };

export default function MotoboysPage() {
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
        <Loaded />
      </Suspense>
    </main>
  );
}

/** Só o Administrador remove motoboy. A última conferência de cada um vem do banco. */
async function Loaded() {
  await connection();
  const [{ rule, couriers, shift, locations, storeLocation, settlements }, role, store] = await Promise.all([getCourierShift(), getRole(), getCurrentStore()]);
  const checks = await lastChecks(store.slug);
  return (
    <>
      <ShiftTable rule={rule} couriers={couriers} shift={shift} settlements={settlements} canEditRule={role === "admin"} />
      <TeamPanel couriers={couriers} locations={locations} storeLocation={(await storeOrigin(store.slug).catch(() => null)) ?? storeLocation} canRemove={role === "admin"} checks={checks} storeSlug={store.slug} storeUrl={storeBase(await publicSub(store.slug), projectOrigin())} />
    </>
  );
}
