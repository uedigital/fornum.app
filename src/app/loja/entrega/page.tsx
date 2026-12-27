import { Suspense } from "react";
import type { Metadata } from "next";
import { getRole } from "@/lib/role-header";
import { can } from "@/lib/roles";
import { getDelivery } from "@/lib/data";
import { DeliveryEditor } from "./delivery-editor";

export const metadata: Metadata = { title: "Entrega" };

async function Editor() {
  const [{ bands, settings }, role] = await Promise.all([getDelivery(), getRole()]);
  if (can.editDelivery(role)) return <DeliveryEditor initialBands={bands} initialSettings={settings} />;
  return (
    <>
      <p className="notice"><span>Taxas e repasses são preços: só o Administrador muda. Aqui você consulta a tabela.</span></p>
      <fieldset className="plain-fieldset" disabled>
        <DeliveryEditor initialBands={bands} initialSettings={settings} />
      </fieldset>
    </>
  );
}

export default function EntregaPage() {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Entrega por km rodado</h1>
          <p>
            A distância vem do Google Maps, pela rota da loja até o endereço do cliente. Cada faixa tem a taxa do cliente e o
            repasse do motoboy.
          </p>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando a tabela…</p>}>
        <Editor />
      </Suspense>
    </main>
  );
}
