import type { Metadata } from "next";
import { getFinance } from "@/lib/data";
import { FinanceView } from "./finance-view";

export const metadata: Metadata = { title: "Financeiro" };

export default async function FinanceiroPage() {
  const data = await getFinance();
  return (
    <main className="page">
      <FinanceView {...data} />
    </main>
  );
}
