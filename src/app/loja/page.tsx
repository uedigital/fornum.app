import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStore, getDiningSettings } from "@/lib/data";
import { listLiveOrders } from "@/lib/data/orders";
import { storeClock, type StoreClock } from "@/lib/data/schedule";
import { hhmm, whenLabel } from "@/lib/hours";
import { getRole } from "@/lib/role-header";
import { publicSub } from "@/lib/data/flags";
import { bioUrl, menuUrl } from "@/lib/store-url";
import { HomeCards } from "./home-cards";

export const metadata: Metadata = { title: "Início" };

function StoreState({ clock }: { clock: StoreClock }) {
  if (clock.open) return <span className="tag tag--ok">Loja aberta</span>;
  if (clock.manual?.state === "closed") {
    return <span className="tag tag--alert">Loja pausada{clock.manual.until ? ` até ${hhmm(clock.manual.until)}` : ""}</span>;
  }
  return <span className="tag tag--muted">Loja fechada{clock.next ? `, abre ${whenLabel(clock.next.start)}` : ""}</span>;
}

async function Inicio() {
  await connection();
  const role = await getRole();
  if (role === "cozinha") redirect("/cozinha");
  const [store, dining, h] = await Promise.all([getCurrentStore(), getDiningSettings(), headers()]);
  const [clock, orders, sub] = await Promise.all([storeClock(store.slug), listLiveOrders(store.slug), publicSub(store.slug)]);
  // pedido do iFood ainda aguardando o próprio iFood não pode ser aceito
  const waiting = orders?.filter((o) => o.status === "analise" && !o.ifood?.waiting).length;
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{store.name}</h1>
          <div className="inicio-state">
            <StoreState clock={clock} />
            {waiting !== undefined && (
              waiting > 0
                ? <Link href="/loja/pedidos">{waiting === 1 ? "1 pedido esperando aceite" : `${waiting} pedidos esperando aceite`}</Link>
                : <span className="muted">Nenhum pedido esperando aceite</span>
            )}
          </div>
        </div>
        <div className="page-actions">
          <a className="btn" href={menuUrl(store.slug, sub, origin)} target="_blank" rel="noreferrer">Ver o cardápio online</a>
          <a className="btn" href={bioUrl(store.slug, sub, origin)} target="_blank" rel="noreferrer">Link da bio</a>
        </div>
      </div>
      <HomeCards role={role} dining={dining} />
    </>
  );
}

/** Tela inicial do painel: é para onde o login e o logo do cabeçalho levam. */
export default function InicioPage() {
  return (
    <main className="page">
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Inicio />
      </Suspense>
    </main>
  );
}
