import { Suspense } from "react";
import type { Metadata } from "next";
import { getRole } from "@/lib/role-header";
import { can } from "@/lib/roles";
import { getCurrentStore, getDelivery } from "@/lib/data";
import Link from "next/link";
import { addressLine, getFlags } from "@/lib/data/flags";
import { mapsOn } from "@/lib/geo";
import { DeliveryEditor } from "./delivery-editor";

export const metadata: Metadata = { title: "Entrega" };

async function Editor() {
  const [{ bands, settings }, role, store] = await Promise.all([getDelivery(), getRole(), getCurrentStore()]);
  const { origin, address } = await getFlags(store.slug);
  const originForm = (
    <section className="panel origin" aria-labelledby="origem">
      <h2 id="origem">Ponto de saída das entregas</h2>
      {!mapsOn() ? (
        <p className="notice notice--alert">O cálculo de distância está desligado: falta a chave do Google Maps na Vercel. Enquanto isso, o cardápio não aceita entrega, só retirada.</p>
      ) : !address ? (
        <p className="notice notice--alert">Falta o endereço da loja. Cadastre em Configurações, Dados da loja.</p>
      ) : (
        <p>
          A rota até cada cliente sai de <strong>{origin?.formatted ?? addressLine(address)}</strong>.{" "}
          {role === "admin" && <Link href="/loja/configuracoes#dados">Trocar em Configurações</Link>}
        </p>
      )}
    </section>
  );
  if (can.editDelivery(role))
    return (
      <>
        {originForm}
        <DeliveryEditor initialBands={bands} initialSettings={settings} storeSlug={store.slug} />
      </>
    );
  return (
    <>
      {originForm}
      <p className="notice"><span>Taxas e repasses são preços: só o Administrador muda. Aqui você consulta a tabela.</span></p>
      <fieldset className="plain-fieldset" disabled>
        <DeliveryEditor initialBands={bands} initialSettings={settings} storeSlug={store.slug} />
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
