import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCurrentStore, getCustomers } from "@/lib/data";
import { CustomerList } from "./customer-list";

export const metadata: Metadata = { title: "Clientes" };

// a lista muda a cada cadastro feito no cardápio: lê na hora do acesso
async function List() {
  await connection();
  return <CustomerList customers={await getCustomers((await getCurrentStore()).slug)} />;
}

export default async function ClientesPage() {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Clientes</h1>
          <p>Quem pede, quanto e quando. Cadastros feitos no cardápio entram aqui na hora, e o WhatsApp é a chave de cada cliente.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn">Exportar lista</button>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando clientes…</p>}>
        <List />
      </Suspense>
    </main>
  );
}
