import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { getFlags } from "@/lib/data/flags";
import { ready } from "@/lib/db";
import { getRole } from "@/lib/role-header";
import { atendenteDe } from "@/lib/atendente/config";
import { limparAntigos, numeros } from "@/lib/atendente/dados";
import { modeloAtual, temChave } from "@/lib/atendente/motor";
import { Panel } from "./panel";
import "./atendente.css";

export const metadata: Metadata = { title: "Atendente" };

async function Loaded() {
  await connection();
  const [store, role] = await Promise.all([getCurrentStore(), getRole()]);
  if (!(await ready())) return <p className="notice notice--alert">O atendente precisa do banco de dados ligado.</p>;
  await limparAntigos();
  const admin = role === "admin";
  const { config, respostas, exemplos } = atendenteDe((await getFlags(store.slug)).atendente);
  return (
    <Panel
      admin={admin}
      hasKey={temChave()}
      model={modeloAtual()}
      config={config}
      respostas={admin ? respostas : []}
      exemplos={admin ? exemplos : []}
      numbers={admin ? await numeros(store.slug) : null}
    />
  );
}

export default function AtendentePage() {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Atendente</h1>
          <p>Responde os clientes no WhatsApp da loja, monta a sacola e leva o cliente a finalizar o pedido pelo app.</p>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Loaded />
      </Suspense>
    </main>
  );
}
