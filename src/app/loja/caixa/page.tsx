import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { listCash, METHOD_LABEL, salesOfDay, validDay } from "@/lib/data/cash";
import { money } from "@/lib/money";
import { getRole } from "@/lib/role-header";
import { CashEntryForm } from "./cash-form";
import { RemoveEntry } from "./remove-button";

export const metadata: Metadata = { title: "Caixa" };

const SALE_LABEL = { pix: "Pix online", credito: "Crédito online", maquininha: "Maquininha na entrega", dinheiro: "Dinheiro na entrega" } as const;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dayLabel = (d: string) => new Date(`${d}T12:00:00-03:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

async function Day({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  await connection();
  const day = validDay((await searchParams).dia);
  const store = await getCurrentStore();
  const [entries, sales, role] = await Promise.all([listCash(store.slug, day), salesOfDay(store.slug, day), getRole()]);

  const salesCents = sales.byMethod.reduce((t, s) => t + s.cents, 0);
  const inCents = entries.filter((e) => e.kind === "entrada").reduce((t, e) => t + e.amountCents, 0);
  const outCents = entries.filter((e) => e.kind === "saida").reduce((t, e) => t + e.amountCents, 0);
  // o que deve estar na gaveta: dinheiro das entregas finalizadas mais as entradas, menos as saídas em dinheiro
  const drawer =
    (sales.byMethod.find((s) => s.method === "dinheiro")?.cents ?? 0) +
    entries.filter((e) => e.method === "dinheiro").reduce((t, e) => t + (e.kind === "entrada" ? e.amountCents : -e.amountCents), 0);

  return (
    <>
      <form className="cash-day" method="get">
        <label className="field">
          <span>Dia</span>
          <input className="input" type="date" name="dia" defaultValue={day} max={validDay(undefined)} />
        </label>
        <button className="btn">Ver</button>
        <p className="muted">{dayLabel(day)}</p>
      </form>

      <dl className="cash-totals">
        <div><dt>Vendas recebidas</dt><dd>{money(salesCents)}</dd></div>
        <div><dt>Outras entradas</dt><dd>{money(inCents)}</dd></div>
        <div><dt>Saídas</dt><dd>{money(outCents)}</dd></div>
        <div className="is-main"><dt>Saldo do dia</dt><dd>{money(salesCents + inCents - outCents)}</dd></div>
        <div><dt>Dinheiro na gaveta</dt><dd>{money(drawer)}</dd></div>
      </dl>

      <div className="cash-grid">
        <div className="cash-col">
          <section className="panel" aria-labelledby="vendas">
            <h2 id="vendas">Vendas pelos pedidos</h2>
            {sales.byMethod.length === 0 ? (
              <p className="muted">Nenhuma venda recebida neste dia.</p>
            ) : (
              <ul className="kv-list">
                {sales.byMethod.map((s) => (
                  <li key={s.method}>
                    <span>{SALE_LABEL[s.method]} <span className="muted">({s.count} {s.count === 1 ? "pedido" : "pedidos"})</span></span>
                    <strong>{money(s.cents)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {sales.pendingCount > 0 && (
              <p className="muted">
                A receber na entrega: {sales.pendingCount} {sales.pendingCount === 1 ? "pedido" : "pedidos"}, {money(sales.pendingCents)}. Entram aqui quando o pedido é finalizado.
              </p>
            )}
          </section>

          <section className="panel" aria-labelledby="movs">
            <h2 id="movs">Lançamentos</h2>
            {entries.length === 0 ? (
              <p className="muted">Nenhum lançamento neste dia.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Hora</th><th>Motivo</th><th>Forma</th><th>Valor</th>{role === "admin" && <th><span className="sr-only">Ações</span></th>}</tr>
                  </thead>
                  <tbody>
                    {entries.map((e) => (
                      <tr key={e.id}>
                        <td>{hhmm(e.createdAt)}</td>
                        <td>
                          {e.reason}
                          {(e.description || e.createdBy) && <span className="cell-sub">{[e.description, e.createdBy && `por ${e.createdBy}`].filter(Boolean).join(", ")}</span>}
                        </td>
                        <td>{METHOD_LABEL[e.method]}</td>
                        <td className={e.kind === "saida" ? "amount-out" : "amount-in"}>{e.kind === "saida" ? "−" : "+"}{money(e.amountCents)}</td>
                        {role === "admin" && <td><RemoveEntry id={e.id} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <CashEntryForm />
      </div>
    </>
  );
}

export default function CaixaPage({ searchParams }: PageProps<"/loja/caixa">) {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Caixa</h1>
          <p>Entradas e saídas do dia. As vendas dos pedidos entram sozinhas; troco, sangria e pagamentos você lança aqui.</p>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando o caixa…</p>}>
        <Day searchParams={searchParams as Promise<{ dia?: string }>} />
      </Suspense>
    </main>
  );
}
