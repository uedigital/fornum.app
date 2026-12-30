import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { crmOn, listLeads } from "@/lib/data/leads";
import { Resend } from "./resend";

export const metadata: Metadata = { title: "Contatos do site" };

async function Leads() {
  await connection();
  const rows = await listLeads();
  if (!rows) return <p className="notice">Sem banco de dados neste ambiente.</p>;
  const pend = rows.filter((r) => r.status === "pendente").length;
  return (
    <>
      {!crmOn() && <p className="notice notice--alert">O CRM não está configurado (UE_CRM_LEAD_URL e UE_CRM_TOKEN). Os contatos ficam guardados aqui como pendentes.</p>}
      <p>{rows.length} contato(s), {pend} pendente(s) de envio ao CRM da Ué Digital.</p>
      <Resend disabled={!pend || !crmOn()} />
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
        {rows.map((r) => (
          <li key={r.id} style={{ border: "1px solid var(--rule)", borderRadius: 8, padding: 12, background: "var(--surface)", overflowWrap: "anywhere" }}>
            <strong>{r.nome}</strong> · <a href={`https://wa.me/55${r.whatsapp}`} target="_blank" rel="noreferrer">{r.whatsapp}</a>
            {r.restaurante && ` · ${r.restaurante}`}{r.cidade && ` · ${r.cidade}`}
            <br />
            <small className="muted">
              {new Date(r.criadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {r.status === "enviado" ? "Enviado ao CRM" : `Pendente de envio${r.erro ? ` (${r.erro})` : ""}`}
            </small>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function LeadsPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 24, display: "grid", gap: 16 }}>
      <Link href="/loja/configuracoes">Voltar para Configurações</Link>
      <h1>Contatos da página de vendas</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Leads />
      </Suspense>
    </main>
  );
}
