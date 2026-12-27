import type { Metadata } from "next";
import { getDining } from "@/lib/data";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Configurações" };

export default async function ConfiguracoesPage() {
  const { settings } = await getDining();
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Configurações</h1>
          <p>Como a loja atende. O que for desligado aqui some do cardápio, do gestor de pedidos e da cozinha.</p>
        </div>
      </div>
      <SettingsForm initial={settings} />
    </main>
  );
}
