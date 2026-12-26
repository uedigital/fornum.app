import { Suspense } from "react";
import type { Metadata } from "next";
import { getCustomers } from "@/lib/data";
import { CustomerList } from "./customer-list";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage() {
  const customers = await getCustomers();
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Clientes</h1>
          <p>Quem pede, quanto e quando. O telefone do WhatsApp é a chave de cada cliente.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn">Exportar lista</button>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando clientes…</p>}>
        <CustomerList customers={customers} />
      </Suspense>
    </main>
  );
}
