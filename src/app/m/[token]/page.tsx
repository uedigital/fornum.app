import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCourierApp } from "@/lib/data";
import { CourierApp } from "./courier-app";
import { Refresher } from "./refresher";
import "../../c/[loja]/cliente.css";
import "./motoboy.css";

export const metadata: Metadata = { title: "Entregas", robots: { index: false, follow: false } };

export default function MotoboyPage({ params }: PageProps<"/m/[token]">) {
  return (
    <Suspense fallback={<p className="cx-loading">Carregando suas entregas…</p>}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getCourierApp(token);
  if (!data) notFound();
  // lista de pedidos mudou (despacho novo ou finalizado): a tela recomeça com a lista nova
  const key = [...data.orders.map((o) => o.order.code), "|", ...data.done.map((d) => d.orderCode)].join(",");
  return (
    <>
      <CourierApp key={key} {...data} />
      <Refresher />
    </>
  );
}
