import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { listTags } from "@/lib/data/customer-tags";
import { getRole } from "@/lib/role-header";
import { getAccount } from "@/lib/whatsapp/account";
import { listCampaigns } from "@/lib/whatsapp/campaigns";
import { waOn } from "@/lib/whatsapp/graph";
import { listTemplates } from "@/lib/whatsapp/templates";
import { Campaigns } from "./campaigns";

export const metadata: Metadata = { title: "Campanhas" };

async function Loaded() {
  await connection();
  if ((await getRole()) !== "admin") return <p className="panel empty">Só o Administrador cria campanhas.</p>;
  const store = await getCurrentStore();
  const account = waOn() ? await getAccount(store.slug) : null;
  if (!account || account.status === "desconectado") {
    return <p className="panel empty">Conecte o WhatsApp da loja em <Link href="/loja/integracoes#whatsapp">Integrações</Link> para criar campanhas.</p>;
  }
  const [templates, campaigns, tags] = await Promise.all([listTemplates(store.slug), listCampaigns(store.slug), listTags(store.slug)]);
  return <Campaigns templates={templates.filter((t) => t.kind === "marketing")} campaigns={campaigns} tags={tags} />;
}

export default function CampanhasPage() {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Campanhas</h1>
          <p>Ofertas pelo WhatsApp, só para quem aceitou receber promoções. Quem responde SAIR deixa de receber.</p>
        </div>
        <div className="page-actions">
          <Link className="btn" href="/loja/clientes">Voltar para Clientes</Link>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando campanhas…</p>}>
        <Loaded />
      </Suspense>
    </main>
  );
}
