import type { Metadata } from "next";
import { getDelivery } from "@/lib/data";
import { DeliveryEditor } from "./delivery-editor";

export const metadata: Metadata = { title: "Entrega" };

export default async function EntregaPage() {
  const { bands, settings } = await getDelivery();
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
      <DeliveryEditor initialBands={bands} initialSettings={settings} />
    </main>
  );
}
