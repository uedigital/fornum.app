import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { currentSession, getSession, listSessions, METHOD_LABEL, viewSession, type CashSession, type SessionView } from "@/lib/data/cash";
import { money } from "@/lib/money";
import { getRole } from "@/lib/role-header";
import { CashEntryForm } from "./cash-form";
import { RemoveEntry } from "./remove-button";
import { CloseCash, OpenCash } from "./session-forms";

export const metadata: Metadata = { title: "Caixa" };

const TZ = "America/Sao_Paulo";
const SALE_LABEL = { pix: "Pix online", credito: "Crédito online", maquininha: "Maquininha na entrega", dinheiro: "Dinheiro na entrega", ifood: "Pago no iFood", "99food": "Pago na 99Food" } as const;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const diffOf = (s: CashSession) => (s.countedCents ?? 0) - (s.expectedCents ?? 0);

function DiffTag({ s }: { s: CashSession }) {
  const d = diffOf(s);
  if (d === 0) return <span className="tag tag--ok">Bateu</span>;
  return <span className="tag tag--alert">{d > 0 ? "Sobra" : "Falta"} {money(Math.abs(d))}</span>;
}

function Totals({ v }: { v: SessionView }) {
  const s = v.session;
  return (
    <dl className="cash-totals">
      <div><dt>Troco inicial</dt><dd>{money(s.openingCents)}</dd></div>
      <div><dt>Vendas recebidas</dt><dd>{money(v.salesCents)}</dd></div>
      <div><dt>Mesas e outras entradas</dt><dd>{money(v.inCents)}</dd></div>
      <div><dt>Saídas</dt><dd>{money(v.outCents)}</dd></div>
      {s.closedAt ? (
        <>
          <div><dt>Esperado na gaveta</dt><dd>{money(s.expectedCents ?? 0)}</dd></div>
          <div className="is-main"><dt>Contado</dt><dd>{money(s.countedCents ?? 0)}</dd></div>
        </>
      ) : (
        <>
          <div className="is-main"><dt>Dinheiro na gaveta</dt><dd>{money(v.drawerCents)}</dd></div>
          {v.withCouriersCents > 0 && <div><dt>Com motoboys, sem acerto</dt><dd>{money(v.withCouriersCents)}</dd></div>}
        </>
      )}
    </dl>
  );
}

function Movements({ v, canDelete }: { v: SessionView; canDelete: boolean }) {
  return (
    <div className="cash-col">
      <section className="panel" aria-labelledby="vendas">
        <h2 id="vendas">Vendas pelos pedidos</h2>
        {v.sales.byMethod.length === 0 ? (
          <p className="muted">Nenhuma venda recebida neste turno.</p>
        ) : (
          <ul className="cash-sales">
            {v.sales.byMethod.map((x) => (
              <li key={x.method}>
                <span>{SALE_LABEL[x.method]} <span className="muted">({x.count} {x.count === 1 ? "pedido" : "pedidos"})</span></span>
                <strong>{money(x.cents)}</strong>
              </li>
            ))}
          </ul>
        )}
        {v.sales.pendingCount > 0 && (
          <p className="muted">
            A receber na entrega: {v.sales.pendingCount} {v.sales.pendingCount === 1 ? "pedido" : "pedidos"}, {money(v.sales.pendingCents)}. Entram quando o pedido é finalizado.
          </p>
        )}
      </section>
      <section className="panel" aria-labelledby="movs">
        <h2 id="movs">Lançamentos</h2>
        {v.entries.length === 0 ? (
          <p className="muted">Nenhum lançamento neste turno.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Hora</th><th>Motivo</th><th>Forma</th><th>Valor</th>{canDelete && <th><span className="sr-only">Ações</span></th>}</tr>
              </thead>
              <tbody>
                {v.entries.map((e) => (
                  <tr key={e.id} className={e.canceledAt ? "is-canceled" : undefined}>
                    <td className="nowrap">{hhmm(e.createdAt)}</td>
                    <td>
                      {e.reason}
                      <span className="cell-sub">{[e.description, `lançado por ${e.createdBy}`].filter(Boolean).join(", ")}</span>
                      {e.canceledAt && <span className="cell-sub cash-canceled">Cancelado por {e.canceledBy} às {hhmm(e.canceledAt)}. Não entra na conta.</span>}
                    </td>
                    <td className="nowrap">{METHOD_LABEL[e.method]}</td>
                    <td className={e.canceledAt ? undefined : e.kind === "saida" ? "amount-out" : "amount-in"}>{e.kind === "saida" ? "−" : "+"}{money(e.amountCents)}</td>
                    {canDelete && <td>{!e.canceledAt && <RemoveEntry id={e.id} />}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function History({ list, current }: { list: CashSession[]; current?: string }) {
  const closed = list.filter((s) => s.closedAt);
  if (closed.length === 0) return null;
  return (
    <section className="panel cash-history" aria-labelledby="hist">
      <h2 id="hist">Turnos fechados</h2>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Turno</th><th>Abriu e fechou</th><th>Contado</th><th>Resultado</th></tr></thead>
          <tbody>
            {closed.map((s) => (
              <tr key={s.id} className={s.id === current ? "is-current" : undefined}>
                <td>
                  <Link className="cell-link" href={`/loja/caixa?turno=${s.id}`}>{when(s.openedAt)}</Link>
                  <span className="cell-sub">até {when(s.closedAt!)}</span>
                </td>
                <td>{s.openedBy ?? "sem registro"}<span className="cell-sub">fechou: {s.closedBy ?? "sem registro"}</span></td>
                <td className="nowrap">{money(s.countedCents ?? 0)}</td>
                <td><DiffTag s={s} />{s.note && <span className="cell-sub">{s.note}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function Caixa({ searchParams }: { searchParams: Promise<{ turno?: string }> }) {
  await connection();
  const { turno } = await searchParams;
  const store = await getCurrentStore();
  const [open, list, role] = await Promise.all([currentSession(store.slug), listSessions(store.slug), getRole()]);

  // um turno fechado do histórico
  if (turno && turno !== open?.id) {
    const s = await getSession(store.slug, turno);
    if (s) {
      const v = await viewSession(store.slug, s);
      return (
        <>
          <div className="cash-status">
            <p>Turno de <strong>{when(s.openedAt)}</strong> até <strong>{when(s.closedAt!)}</strong>. Aberto por {s.openedBy ?? "sem registro"}, fechado por {s.closedBy ?? "sem registro"}. <DiffTag s={s} /></p>
            <Link className="btn" href="/loja/caixa">Voltar ao caixa de agora</Link>
          </div>
          {s.note && <p className="notice">Observação do fechamento: {s.note}</p>}
          <Totals v={v} />
          <Movements v={v} canDelete={false} />
          <History list={list} current={s.id} />
        </>
      );
    }
  }

  if (!open) {
    return (
      <>
        <div className="cash-status"><p><span className="tag tag--muted">Caixa fechado</span> Abra o caixa para começar o turno.</p></div>
        <div className="cash-open"><OpenCash /></div>
        <History list={list} />
      </>
    );
  }

  const v = await viewSession(store.slug, open);
  return (
    <>
      <div className="cash-status">
        <p><span className="tag tag--ok">Caixa aberto</span> desde {when(open.openedAt)}, por {open.openedBy ?? "sem registro"}.</p>
      </div>
      <Totals v={v} />
      <div className="cash-grid">
        <Movements v={v} canDelete={role === "admin"} />
        <div className="cash-col">
          <CashEntryForm />
          <CloseCash expectedCents={v.drawerCents} withCouriersCents={v.withCouriersCents} />
        </div>
      </div>
      <History list={list} />
    </>
  );
}

export default function CaixaPage({ searchParams }: PageProps<"/loja/caixa">) {
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Caixa</h1>
          <p>Abra com o troco, lance as entradas e saídas do turno e feche contando a gaveta. As vendas dos pedidos entram sozinhas.</p>
        </div>
      </div>
      <Suspense fallback={<p className="muted">Carregando o caixa…</p>}>
        <Caixa searchParams={searchParams as Promise<{ turno?: string }>} />
      </Suspense>
    </main>
  );
}
