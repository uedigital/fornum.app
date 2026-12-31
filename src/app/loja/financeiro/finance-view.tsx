"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconChevron, IconInfo, IconPlus, IconUpload } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import { priceFor } from "@/lib/pricing";
import type { FinanceSettings } from "@/lib/data/flags";
import { cardFeePct, cardTierFor, type CardTier } from "@/lib/fees";
import type { DraftItem, Ingredient, MonthTotals, RecipeLine } from "@/lib/data/finance";
import type { ExpenseCategory, PurchaseInvoice, PurchaseInvoiceItem } from "@/lib/types";

type Inv = Omit<PurchaseInvoice, "items"> & { items: (PurchaseInvoiceItem & { id: string })[] };
type Prod = { id: string; name: string; priceCents: number; promoPriceCents: number | null; isPizza: boolean; categoryId: string };

const SOURCE_LABEL: Record<PurchaseInvoiceItem["categorySource"], string> = {
  aprendida: "Aprendida",
  ncm: "Sugerida pelo código fiscal",
  loja: "Escolhida pela loja",
};
const UNIT_LABEL = { g: "g", ml: "ml", un: "un" } as const;
const pct2 = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const pct = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const fixedTotal = (s: FinanceSettings) => s.rentCents + s.powerCents + s.internetCents + s.proLaboreCents + s.salariesCents + s.otherCents;
/** custo por grama em centavos → "R$ 32,50/kg" */
function perBig(costPerBase: number, base: "g" | "ml" | "un") {
  return base === "un" ? `${money(Math.round(costPerBase))}/un` : `${money(Math.round(costPerBase * 1000))}/${base === "g" ? "kg" : "L"}`;
}

async function post(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.erro ?? "Não deu para salvar.");
  return data;
}

export function FinanceView(props: {
  tab: string;
  years: number[];
  current: string;
  month: string;
  totals: MonthTotals;
  prev: MonthTotals | null;
  categories: ExpenseCategory[];
  invoices: Inv[];
  settings: FinanceSettings;
  sold30: number;
  ingredients: Ingredient[];
  recipes: Record<string, RecipeLine[]>;
  products: Prod[];
  menuCategories: { id: string; name: string }[];
  resaleCategoryIds: string[];
  feeFromSales: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState(["resultado", "notas", "custos", "precos"].includes(props.tab) ? props.tab : "resultado");
  const go = (q: Record<string, string>) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    router.push(u.pathname + u.search);
  };
  const [year, mon] = props.month.split("-");
  const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const move = (by: number) => {
    const d = new Date(Date.UTC(Number(year), Number(mon) - 1 + by, 1));
    const y = d.getUTCFullYear();
    if (!props.years.includes(y)) return;
    go({ mes: `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, aba: tab });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Financeiro</h1>
          <p>Notas de compra, custos fixos, resultado do mês e o preço que cada pizza precisa ter para dar {pct(props.settings.profitPct)} de lucro.</p>
        </div>
        <div className="page-actions">
          <div className="month-pick">
            <button type="button" className="btn btn--ghost btn--sm" aria-label="Mês anterior" onClick={() => move(-1)}>‹</button>
            <label className="sr-only" htmlFor="fin-ano">Ano</label>
            <select id="fin-ano" className="input input--sm" value={year} onChange={(e) => go({ mes: `${e.target.value}-${mon}`, aba: tab })}>
              {props.years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <div className="seg month-seg" role="group" aria-label={`Mês de ${year}`}>
              {MONTHS.map((m, i) => {
                const id = `${year}-${String(i + 1).padStart(2, "0")}`;
                return (
                  <button key={m} type="button" className="btn btn--ghost" aria-pressed={id === props.month} aria-current={id === props.current ? "date" : undefined} onClick={() => go({ mes: id, aba: tab })}>
                    {m}
                  </button>
                );
              })}
            </div>
            <button type="button" className="btn btn--ghost btn--sm" aria-label="Próximo mês" onClick={() => move(1)}>›</button>
          </div>
        </div>
      </div>
      <div className="seg fin-tabs" role="tablist" aria-label="Partes do financeiro">
        {[["resultado", "Resultado"], ["notas", "Notas de compra"], ["custos", "Custos fixos"], ["precos", "Preço sugerido"]].map(([id, name]) => (
          <button key={id} type="button" role="tab" className="btn btn--ghost" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      {tab === "resultado" && <Result {...props} />}
      {tab === "notas" && <Invoices categories={props.categories} invoices={props.invoices} monthLabel={props.totals.label} month={props.month} onChange={(mes) => (mes && mes !== props.month ? go({ mes, aba: "notas" }) : router.refresh())} />}
      {tab === "custos" && <Costs monthSalesCents={props.totals.salesCents} monthLabel={props.totals.label} feeUsed={props.settings.paymentFeePct} feeFromSales={props.feeFromSales} settings={props.settings} sold30={props.sold30} menuCategories={props.menuCategories} resaleIds={props.resaleCategoryIds} onSaved={() => router.refresh()} />}
      {tab === "precos" && <Prices {...props} onSaved={() => router.refresh()} />}
    </>
  );
}

// ---------- resultado ----------

function Result({ totals: t, prev, categories, settings }: { totals: MonthTotals; prev: MonthTotals | null; categories: ExpenseCategory[]; settings: FinanceSettings }) {
  const result = t.salesCents - t.feesCents - t.taxCents - t.purchasesCents - t.fixedCostsCents - t.couriersCents;
  const resultPct = t.salesCents ? (result / t.salesCents) * 100 : null;
  const cmvPct = t.salesCents ? (t.purchasesCents / t.salesCents) * 100 : null;
  const max = Math.max(...Object.values(t.purchasesByCategory), 1);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const noCosts = fixedTotal(settings) === 0;
  return (
    <div className="grid-2">
      <section className="panel" aria-labelledby="res">
        <h2 id="res" style={{ marginBottom: 8 }}>Resultado de {t.label}</h2>
        <div className="result-list num">
          <div><span>Vendas no Fornum ({t.orders} {t.orders === 1 ? "pedido" : "pedidos"})</span><span>{money(t.salesCents + t.loyaltyCents)}</span></div>
          {t.loyaltyCents > 0 && <div><span>Custo de fidelização (cashback e prêmios)</span><span>−{money(t.loyaltyCents)}</span></div>}
          <div><span>Taxas de cartão, Pix, iFood e 99Food (pela forma de pagamento e pela comissão)</span><span>−{money(t.feesCents)}</span></div>
          {(settings.taxPct > 0 || settings.resaleTaxPct > 0) && (
            <div>
              <span>Imposto ({pct(settings.taxPct)} na produção, {pct(settings.resaleTaxPct)} nas bebidas de revenda: {money(t.resaleCents)} de bebidas no mês)</span>
              <span>−{money(t.taxCents)}</span>
            </div>
          )}
          <div><span>Compras (notas de compra)</span><span>−{money(t.purchasesCents)}</span></div>
          <div><span>Custos fixos</span><span>−{money(t.fixedCostsCents)}</span></div>
          <div><span>Motoboys (pagos pelo caixa)</span><span>−{money(t.couriersCents)}</span></div>
          <div>
            <span>Lucro {resultPct !== null && <small className="muted">({pct(resultPct)} das vendas, meta {pct(settings.profitPct)})</small>}</span>
            <span style={{ color: result < 0 ? "var(--alert-ink)" : "var(--ok)" }}>{result < 0 ? "−" : ""}{money(Math.abs(result))}</span>
          </div>
        </div>
        {cmvPct !== null && (
          <p className="muted" style={{ fontSize: "var(--t-sm)", marginTop: 8 }}>
            Compras são {pct(cmvPct)} das vendas no mês (CMV). {prev && prev.salesCents > 0 ? `No mês anterior: ${pct((prev.purchasesCents / prev.salesCents) * 100)}.` : ""}
          </p>
        )}
        {noCosts && (
          <p className="notice" style={{ marginTop: 12 }}>
            <IconInfo size={18} />
            <span>Os custos fixos ainda estão zerados. Preencha aluguel, luz, internet, pró-labore e salários na aba Custos fixos para o lucro ficar certo.</span>
          </p>
        )}
        <p className="notice" style={{ marginTop: 12 }}>
          <IconInfo size={18} />
          <span>Só as vendas feitas pelo Fornum. Pix e crédito pelo cardápio usam as taxas do Mercado Pago; pagamento na maquininha usa a mistura de débito, crédito e vale informada em Custos fixos; dinheiro não tem taxa. Pedido do iFood paga só a comissão do iFood informada em Custos fixos.</span>
        </p>
      </section>

      <section className="panel" aria-labelledby="cats" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <h2 id="cats">Compras por categoria</h2>
          <span className="muted num" style={{ fontSize: "var(--t-sm)" }}>Total {money(t.purchasesCents)}</span>
        </div>
        {t.purchasesCents === 0 ? (
          <p className="empty">Nenhuma nota de compra lançada em {t.label}. Lance pela aba Notas de compra.</p>
        ) : (
          <div className="bars">
            {Object.entries(t.purchasesByCategory)
              .sort((a, b) => b[1] - a[1])
              .map(([id, v]) => (
                <div className="bar" key={id}>
                  <span>{catName(id)}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ display: "block", transform: `scaleX(${v / max})` }} /></span>
                  <span className="num">{money(v)} <small className="muted">{Math.round((v / t.purchasesCents) * 100)}%</small></span>
                </div>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ---------- notas de compra ----------

function Invoices({ categories, invoices, monthLabel, month, onChange }: { categories: ExpenseCategory[]; invoices: Inv[]; monthLabel: string; month: string; onChange: (mes?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [del, setDel] = useState<string | null>(null);
  const byCategory = (inv: Inv) => {
    if (inv.source === "foto") return inv.categoryId ? [inv.categoryId] : [];
    return [...new Set(inv.items.map((i) => i.categoryId))];
  };
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const change = async (body: unknown, ok: string) => {
    setMsg({});
    try {
      await post("/api/financeiro/notas", "POST", body);
      setMsg({ ok });
      onChange();
    } catch (e) {
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para salvar." });
    }
  };
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="nfs">
      <div className="cat-head">
        <div>
          <h2 id="nfs" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Notas de {monthLabel}</h2>
          <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
            Pelo XML, cada item ganha a sua categoria e o preço vai para o custo dos insumos do Preço sugerido. Trocou a categoria de um item uma vez, as próximas notas já vêm assim.
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}><IconUpload />Lançar nota</button>
      </div>
      {msg.ok && <div className="notice notice--ok" role="status">{msg.ok}</div>}
      {msg.erro && <div className="notice notice--alert" role="alert">{msg.erro}</div>}
      {invoices.length === 0 ? (
        <p className="panel empty">Nenhuma nota neste mês.</p>
      ) : (
        <div className="table-wrap">
          <table className="table table--fit">
            <thead>
              <tr><th>Data</th><th>Fornecedor</th><th>Categorias</th><th className="r">Valor</th><th><span className="sr-only">Ações</span></th></tr>
            </thead>
            <tbody>
              {invoices.map((n) => {
                const cats = byCategory(n);
                const isOpen = openRow === n.id;
                return (
                  <Fragment key={n.id}>
                    <tr>
                      <td className="num">{n.date}</td>
                      <td>
                        {n.source === "xml" ? (
                          <button type="button" className="row-toggle" aria-expanded={isOpen} onClick={() => setOpenRow(isOpen ? null : n.id)}>
                            <IconChevron size={14} />
                            {n.supplier}
                            <span className="muted">{n.items.length} {n.items.length === 1 ? "item" : "itens"}</span>
                          </button>
                        ) : (
                          <>{n.supplier} <span className="muted">sem XML</span></>
                        )}
                      </td>
                      <td>
                        {n.source === "foto" ? (
                          <select aria-label={`Categoria da nota de ${n.supplier}`} className="input input--sm" value={n.categoryId} onChange={(e) => void change({ acao: "categoria", invoiceId: n.id, categoryId: e.target.value }, "Categoria trocada.")}>
                            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        ) : (
                          <span className="cat-chips">{cats.map((c) => <span key={c} className="tag tag--muted">{catName(c)}</span>)}</span>
                        )}
                      </td>
                      <td className="r num">{money(n.totalCents)}</td>
                      <td className="r">
                        {del === n.id ? (
                          <span className="prod-actions">
                            <button type="button" className="btn btn--sm btn--danger" onClick={() => { setDel(null); void change({ acao: "apagar", id: n.id }, "Nota apagada."); }}>Confirmar</button>
                            <button type="button" className="btn btn--sm btn--ghost" onClick={() => setDel(null)}>Não</button>
                          </span>
                        ) : (
                          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setDel(n.id)}>Apagar</button>
                        )}
                      </td>
                    </tr>
                    {n.source === "xml" && isOpen && (
                      <tr className="items-row">
                        <td colSpan={5}>
                          <ul className="nf-items">
                            {n.items.map((it) => (
                              <li key={it.id}>
                                <span>{it.description}<small className="src-note num">NCM {it.ncm || "não informado"}</small></span>
                                <span>
                                  <select aria-label={`Categoria de ${it.description}`} className="input input--sm" value={it.categoryId} onChange={(e) => void change({ acao: "categoria", itemId: it.id, categoryId: e.target.value }, `“${it.description}” agora é ${catName(e.target.value)}. As próximas notas com esse produto já vêm assim.`)}>
                                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                  </select>
                                  <small className="src-note">{SOURCE_LABEL[it.categorySource]}</small>
                                </span>
                                <span className="num r">{money(it.totalCents)}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <InvoiceDialog
        open={open}
        categories={categories}
        onClose={() => setOpen(false)}
        onSaved={(m, mes) => {
          setOpen(false);
          const other = mes && mes !== month;
          const label = mes ? new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }) : "";
          setMsg({ ok: other ? `${m} Ela entrou em ${label}, pela data de emissão.` : m });
          onChange(mes);
        }}
      />
    </section>
  );
}

function InvoiceDialog({ open, categories, onClose, onSaved }: { open: boolean; categories: ExpenseCategory[]; onClose: () => void; onSaved: (msg: string, mes?: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"none" | "xml" | "foto">("none");
  const [xml, setXml] = useState("");
  const [head, setHead] = useState<{ supplier: string; cnpj: string; number: string; totalCents: number; issuedAt: string } | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [supplier, setSupplier] = useState("");
  const [cat, setCat] = useState(categories[0]?.id ?? "");
  const [total, setTotal] = useState(0);
  const [date, setDate] = useState(() => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const reset = () => { setMode("none"); setXml(""); setHead(null); setItems([]); setSupplier(""); setTotal(0); setErr(null); };
  const missing = items.filter((i) => !i.categoryId).length;
  const ok = mode === "xml" ? items.length > 0 && missing === 0 : mode === "foto" ? supplier.trim() !== "" && total > 0 && !!cat : false;

  const readXml = async (f: File) => {
    setErr(null);
    setBusy(true);
    try {
      const text = await f.text();
      const r = await post("/api/financeiro/notas", "POST", { acao: "ler", xml: text });
      setXml(text);
      setHead(r.nota);
      setItems(r.itens);
      setMode("xml");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não consegui ler o XML.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (mode === "xml") {
        const r = await post("/api/financeiro/notas", "POST", { acao: "salvar", xml, escolhas: items.map((i) => ({ line: i.line, categoryId: i.categoryId, contentQty: i.contentQty, baseUnit: i.baseUnit })) });
        onSaved(`Nota de ${head?.supplier} lançada com ${items.length} itens. Os preços já entram no custo dos insumos.`, r.mes);
      } else {
        const r = await post("/api/financeiro/notas", "POST", { acao: "foto", fornecedor: supplier, totalCents: total, categoryId: cat, data: date });
        onSaved(`Nota de ${supplier} lançada.`, r.mes);
      }
      reset();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não deu para salvar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="modal modal--wide" onClose={() => { reset(); onClose(); }} aria-labelledby="nf-title">
      <form onSubmit={(e) => { e.preventDefault(); if (ok && !busy) void save(); }}>
        <div className="modal-head">
          <h2 id="nf-title">Lançar nota de compra</h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Fechar</button>
        </div>
        <div className="modal-body">
          {mode === "none" && (
            <>
              <label className="drop">
                <IconUpload size={20} />
                <span><strong>{busy ? "Lendo a nota…" : "Envie o XML da nota"}</strong></span>
                <span className="muted" style={{ fontSize: "var(--t-xs)" }}>O fornecedor manda o XML junto com o boleto ou por e-mail. Com ele, cada item vem separado, com categoria e preço.</span>
                <input type="file" accept=".xml,text/xml,application/xml" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void readXml(f); }} />
              </label>
              <button type="button" className="btn btn--ghost" onClick={() => setMode("foto")}>Não tenho o XML: lançar só o valor</button>
            </>
          )}
          {err && <p className="field-error" role="alert">{err}</p>}

          {mode === "xml" && head && (
            <>
              <p style={{ fontSize: "var(--t-sm)" }}>
                <strong>{head.supplier}</strong>{" "}
                <span className="muted num">NF {head.number}, {new Date(head.issuedAt).toLocaleDateString("pt-BR")}, {items.length} itens, {money(head.totalCents)}</span>
              </p>
              <ul className="nf-items nf-items--draft">
                {items.map((it, k) => (
                  <li key={it.line}>
                    <span>
                      {it.description}
                      <small className="src-note num">{it.qty.toLocaleString("pt-BR")} {it.unit} × {money(Math.round(it.unitCents))}</small>
                    </span>
                    <span>
                      <select
                        aria-label={`Categoria de ${it.description}`}
                        className="input input--sm"
                        value={it.categoryId}
                        aria-invalid={!it.categoryId || undefined}
                        onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, categoryId: e.target.value, categorySource: "loja" } : x)))}
                      >
                        <option value="" disabled>Escolha a categoria</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <small className="src-note">{it.categoryId ? SOURCE_LABEL[it.categorySource] : "Sem sugestão: escolha uma vez e fica aprendido"}</small>
                    </span>
                    <span className="nf-content">
                      <label className="sr-only" htmlFor={`c-${it.line}`}>Quanto vem em cada {it.unit}</label>
                      <span className="muted">1 {it.unit} =</span>
                      <input id={`c-${it.line}`} className="input input--sm num" inputMode="decimal" value={String(it.contentQty).replace(".", ",")} onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); setItems(items.map((x, j) => (j === k ? { ...x, contentQty: Number.isFinite(v) ? v : x.contentQty } : x))); }} />
                      <select aria-label="Unidade" className="input input--sm" value={it.baseUnit} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, baseUnit: e.target.value as DraftItem["baseUnit"] } : x)))}>
                        <option value="g">g</option><option value="ml">ml</option><option value="un">un</option>
                      </select>
                    </span>
                    <span className="num r">{money(it.totalCents)}</span>
                  </li>
                ))}
              </ul>
              <p className="muted" style={{ fontSize: "var(--t-xs)" }}>
                “1 {items[0]?.unit ?? "UN"} =” é quanto vem em cada unidade da nota (ex.: a caixa tem 12 latas, o pacote tem 25 kg = 25000 g). Já vem preenchido pela descrição; confira uma vez e fica aprendido.
              </p>
              {missing > 0 && <p className="field-error">Falta escolher a categoria de {missing} {missing === 1 ? "item" : "itens"}.</p>}
            </>
          )}

          {mode === "foto" && (
            <>
              <div className="notice"><IconInfo size={18} /><span>Sem o XML, a nota entra inteira numa categoria e não atualiza o custo dos insumos.</span></div>
              <label className="field"><span>Fornecedor</span><input className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} /></label>
              <div className="row-2">
                <label className="field">
                  <span>Categoria</span>
                  <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <MoneyField label="Valor da nota" cents={total} onChange={setTotal} />
              </div>
              <label className="field"><span>Data da compra</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            </>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={() => (mode === "none" ? onClose() : reset())}>{mode === "none" ? "Cancelar" : "Voltar"}</button>
          <button type="submit" className="btn btn--primary" disabled={!ok || busy}>{busy && mode !== "none" ? "Salvando…" : "Lançar nota"}</button>
        </div>
      </form>
    </dialog>
  );
}

// ---------- custos fixos ----------

function Costs({ settings, sold30, menuCategories, resaleIds, onSaved, feeUsed, feeFromSales, monthSalesCents, monthLabel }: { monthSalesCents: number; monthLabel: string; feeUsed: number; feeFromSales: boolean; settings: FinanceSettings; sold30: number; menuCategories: { id: string; name: string }[]; resaleIds: string[]; onSaved: () => void }) {
  const [s, setS] = useState<FinanceSettings>({ ...settings, resaleCategoryIds: settings.resaleCategoryIds ?? resaleIds });
  const resale = new Set(s.resaleCategoryIds ?? []);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof FinanceSettings) => (v: number) => setS({ ...s, [k]: v });
  const total = fixedTotal(s);
  const pizzas = s.pizzasPerMonth ?? sold30;
  type PctKey = "taxPct" | "resaleTaxPct" | "profitPct" | "cardPixPct" | "voucherPct" | "mixDebitPct" | "mixCreditPct" | "mixPixPct" | "mixVoucherPct" | "food99FeePct" | "mpCreditPct" | "mpPixPct" | "ifoodFeePct";
  const numField = (k: PctKey, label: string, hint?: string) => (
    <PctField key={k} label={label} hint={hint} value={s[k]} onChange={(v) => setS({ ...s, [k]: v })} />
  );
  const mix = s.mixDebitPct + s.mixCreditPct + s.mixPixPct + s.mixVoucherPct;
  const tier = cardTierFor(s, monthSalesCents);
  const mixAvg = cardFeePct(s, monthSalesCents);
  const setTier = (i: number, k: keyof CardTier, v: number) => setS({ ...s, cardTiers: s.cardTiers.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
  const tierName = (i: number) => (i === 0 ? (s.cardTiers[1] ? `Até ${money(s.cardTiers[1].fromCents)}` : "Qualquer faturamento") : `Acima de ${money(s.cardTiers[i].fromCents)}`);
  return (
    <form
      className="panel fin-costs"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg({});
        try {
          await post("/api/financeiro/custos", "PUT", s);
          setMsg({ ok: "Custos salvos. O resultado e os preços sugeridos já usam os valores novos." });
          onSaved();
        } catch (err) {
          setMsg({ erro: err instanceof Error ? err.message : "Não deu para salvar." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Custos fixos do mês</h2>
      <p className="muted">O que a loja paga todo mês, vendendo muito ou pouco. Entra no resultado e é dividido entre as pizzas no preço sugerido.</p>
      <div className="fin-grid">
        <MoneyField label="Aluguel" cents={s.rentCents} onChange={set("rentCents")} />
        <MoneyField label="Luz" cents={s.powerCents} onChange={set("powerCents")} />
        <MoneyField label="Internet e telefone" cents={s.internetCents} onChange={set("internetCents")} />
        <MoneyField label="Pró-labore (retirada dos sócios)" cents={s.proLaboreCents} onChange={set("proLaboreCents")} />
        <MoneyField label="Salários e encargos" cents={s.salariesCents} onChange={set("salariesCents")} />
        <MoneyField label="Outros fixos (contador, sistemas, água)" cents={s.otherCents} onChange={set("otherCents")} />
      </div>
      <p className="fin-total num">Total fixo por mês: <strong>{money(total)}</strong></p>

      <h3>Quantas pizzas por mês</h3>
      <div className="fin-grid">
        <label className="field">
          <span>Pizzas vendidas por mês</span>
          <input className="input num" inputMode="numeric" placeholder={sold30 ? String(sold30) : "Ex.: 900"} value={s.pizzasPerMonth ?? ""} onChange={(e) => { const v = Math.round(Number(e.target.value.replace(/\D/g, ""))); setS({ ...s, pizzasPerMonth: v > 0 ? v : null }); }} />
          <small className="muted">
            {sold30 ? `O Fornum registrou ${sold30} pizzas nos últimos 30 dias. Deixe em branco para usar esse número.` : "Conte as vendas de todos os canais (balcão, telefone, iFood). Ainda não há vendas suficientes no Fornum."}
          </small>
        </label>
        <div className="fin-callout">
          <span className="muted">Custo fixo de cada pizza</span>
          <strong className="num">{pizzas > 0 ? money(Math.round(total / pizzas)) : "informe as pizzas por mês"}</strong>
        </div>
      </div>

      <h3>Taxas da maquininha</h3>
      <p className="muted">Tabela da sua maquininha (Visa e Mastercard, recebimento em 1 dia útil, já com a antecipação). A taxa cai conforme o faturamento do mês, e o Fornum escolhe a faixa pelas vendas do mês. Se a maquininha mudar a tabela, altere aqui.</p>
      <div className="fin-tiers">
        {s.cardTiers.map((x, i) => (
          <div className="fin-tier" key={i}>
            {i === 0 ? (
              <div className="fin-tier-name"><span className="muted">Faixa</span><strong>{tierName(0)}</strong></div>
            ) : (
              <MoneyField label="Faturamento do mês acima de" cents={x.fromCents} onChange={(v) => setTier(i, "fromCents", v)} />
            )}
            <PctField label="Débito" value={x.debitPct} onChange={(v) => setTier(i, "debitPct", v)} />
            <PctField label="Crédito à vista" value={x.creditPct} onChange={(v) => setTier(i, "creditPct", v)} />
          </div>
        ))}
      </div>
      <div className="fin-grid fin-grid--3">
        {numField("cardPixPct", "Pix na maquininha")}
        {numField("voucherPct", "Vale-refeição e alimentação", "Não está na tabela: confira no contrato do vale.")}
      </div>
      <p className="muted">O Fornum não sabe que tipo de pagamento entrou na maquininha. Informe quanto das vendas nela costuma ser de cada tipo.</p>
      <div className="fin-grid fin-grid--3">
        {numField("mixDebitPct", "Débito")}
        {numField("mixCreditPct", "Crédito")}
        {numField("mixPixPct", "Pix")}
        {numField("mixVoucherPct", "Vale")}
      </div>
      {Math.round(mix) !== 100 ? (
        <p className="field-error">Débito, crédito, Pix e vale precisam somar 100%. Hoje somam {pct(mix)}.</p>
      ) : (
        <p className="muted num">
          {monthLabel}: {money(monthSalesCents)} em vendas no Fornum, vale a faixa “{tierName(s.cardTiers.indexOf(tier))}” (débito {pct2(tier.debitPct)}, crédito {pct2(tier.creditPct)}). Taxa média na maquininha: {pct2(Math.round(mixAvg * 100) / 100)}.
        </p>
      )}

      <h3>Taxas do Mercado Pago (pagamento pelo cardápio)</h3>
      <p className="muted">Pelo cardápio o cliente paga com Pix ou crédito à vista, sem parcelar e sem boleto. O dinheiro cai na hora. O Fornum sabe se cada pedido foi Pix ou crédito.</p>
      <div className="fin-grid">
        {numField("mpCreditPct", "Crédito à vista, recebimento na hora")}
        {numField("mpPixPct", "Pix, recebimento na hora")}
      </div>
      <p className="muted num">
        {feeFromSales ? `Pelas vendas deste mês e do anterior, a taxa média que saiu foi de ${pct2(feeUsed)}. É essa que entra no preço sugerido.` : `Ainda sem vendas: o preço sugerido usa a taxa média da maquininha (${pct2(feeUsed)}).`}
      </p>

      <h3>Comissão dos apps de delivery</h3>
      <div className="fin-grid">
        {numField("ifoodFeePct", "Comissão do iFood", "Percentual sobre o pedido, conforme o seu plano no iFood. Vale para os pedidos que chegam pelo iFood, no resultado do mês.")}
        {numField("food99FeePct", "Comissão da 99Food", "Percentual sobre o pedido, conforme o seu contrato com a 99Food. Vale para os pedidos que chegam pela 99Food, no resultado do mês.")}
      </div>

      <h3>Lucro desejado</h3>
      <div className="fin-grid">
        {numField("profitPct", "Lucro desejado", `A meta é ${pct(s.profitPct)}. Ela vale para o resultado do mês e para o preço sugerido.`)}
      </div>

      <h3>Imposto sobre a venda</h3>
      <p className="muted">
        Pizza e bebida pagam diferente. A pizza é produção da casa e paga o imposto cheio (no Simples Nacional, Anexo I, a partir de 4%). Refrigerante, água e cerveja fechados são revenda: o PIS, a Cofins e o ICMS já foram pagos antes (monofásico e substituição tributária), então o imposto é menor. Suco natural e drinque feitos na casa entram como produção. As duas porcentagens são do seu contador.
      </p>
      <div className="fin-grid">
        {numField("taxPct", "Imposto na produção da casa", "Pizza, doce, suco natural. A alíquota efetiva do DAS.")}
        {numField("resaleTaxPct", "Imposto nas bebidas de revenda", "Refrigerante, água, cerveja fechados.")}
      </div>
      <fieldset className="field">
        <legend>Categorias do cardápio que são revenda</legend>
        <div className="chips" role="group">
          {menuCategories.map((c) => (
            <button key={c.id} type="button" className="btn btn--ghost" aria-pressed={resale.has(c.id)} onClick={() => setS({ ...s, resaleCategoryIds: resale.has(c.id) ? [...resale].filter((x) => x !== c.id) : [...resale, c.id] })}>{c.name}</button>
          ))}
        </div>
        <small className="muted">No combo com refri, a parte do refri entra como revenda pelo preço médio das bebidas. Na nota fiscal, o combo também precisa sair com a pizza e o refri separados, cada um com o seu NCM.</small>
      </fieldset>
      {msg.ok && <div className="notice notice--ok" role="status">{msg.ok}</div>}
      {msg.erro && <div className="notice notice--alert" role="alert">{msg.erro}</div>}
      <div><button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Salvando…" : "Salvar custos"}</button></div>
    </form>
  );
}

// ---------- preço sugerido ----------

function Prices({ settings, sold30, ingredients, recipes, products, menuCategories, resaleCategoryIds, onSaved }: { settings: FinanceSettings; sold30: number; ingredients: Ingredient[]; recipes: Record<string, RecipeLine[]>; products: Prod[]; menuCategories: { id: string; name: string }[]; resaleCategoryIds: string[]; onSaved: () => void }) {
  const taxOf = (p: Prod) => (resaleCategoryIds.includes(p.categoryId) ? settings.resaleTaxPct : settings.taxPct);
  const [sel, setSel] = useState<string | null>(null);
  const [showIng, setShowIng] = useState(false);
  const ing = useMemo(() => new Map(ingredients.map((i) => [i.key, i])), [ingredients]);
  const pizzas = settings.pizzasPerMonth ?? sold30;
  const fixedPer = pizzas > 0 ? fixedTotal(settings) / pizzas : 0;
  const cmvOf = (lines: RecipeLine[] = []) => lines.reduce((t, l) => t + (ing.get(l.key)?.costPerBase ?? 0) * l.qty, 0);
  const rows = products.map((p) => {
    const cmv = cmvOf(recipes[p.id]);
    const r = priceFor({ cmvCents: cmv, fixedPerUnitCents: p.isPizza ? fixedPer : 0, feePct: settings.paymentFeePct, taxPct: taxOf(p), profitPct: settings.profitPct, priceCents: p.priceCents });
    return { p, cmv, r };
  });
  const groups = menuCategories.map((c) => ({ c, rows: rows.filter((x) => x.p.categoryId === c.id) })).filter((g) => g.rows.length);
  const done = rows.filter((x) => x.r.status !== "sem_ficha").length;
  const below = rows.filter((x) => x.r.status === "abaixo").length;
  const selected = rows.find((x) => x.p.id === sel) ?? null;

  return (
    <div className="fin-prices">
      <section className="panel">
        <h2>Como o preço é calculado</h2>
        <p className="muted">
          Preço = (insumos da ficha técnica + custo fixo de cada pizza) ÷ (1 − taxa {pct(settings.paymentFeePct)} − imposto − lucro {pct(settings.profitPct)}). Imposto de {pct(settings.taxPct)} no que a casa produz e {pct(settings.resaleTaxPct)} nas bebidas de revenda. O custo dos insumos vem da última nota de compra de cada produto.
          {pizzas > 0 ? ` Custo fixo por pizza hoje: ${money(Math.round(fixedPer))}.` : " Informe os custos fixos e as pizzas por mês na aba Custos fixos."}
        </p>
        <p className="fin-summary">
          <span><strong>{done}</strong> de {rows.length} produtos com ficha técnica</span>
          {below > 0 && <span className="tag tag--alert">{below} abaixo de {pct(settings.profitPct)} de lucro</span>}
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setShowIng(!showIng)}>{showIng ? "Esconder insumos" : `Insumos das notas (${ingredients.length})`}</button>
        </p>
        {ingredients.length === 0 && <p className="notice"><IconInfo size={18} /><span>Ainda não há insumos: lance as notas de compra pelo XML para o custo de cada ingrediente aparecer aqui.</span></p>}
      </section>

      {showIng && <IngredientsPanel ingredients={ingredients} onSaved={onSaved} />}

      <div className="fin-price-layout">
        <section className="panel fin-price-list" aria-label="Produtos">
          {groups.map(({ c, rows }) => (
            <div key={c.id}>
              <h3>{c.name}</h3>
              <ul>
                {rows.map(({ p, r }) => (
                  <li key={p.id}>
                    <button type="button" className="fin-row" aria-pressed={sel === p.id} onClick={() => setSel(p.id)}>
                      <span className="fin-row-name">{p.name}</span>
                      <span className="num">{money(p.priceCents)}</span>
                      {r.status === "sem_ficha" ? (
                        <span className="tag tag--muted">Sem ficha</span>
                      ) : r.status === "abaixo" ? (
                        <span className="tag tag--alert">Lucro {pct(r.marginPct ?? 0)}: sugerido {money(r.suggestedCents ?? 0)}</span>
                      ) : r.status === "impossivel" ? (
                        <span className="tag tag--alert">Revise as porcentagens</span>
                      ) : (
                        <span className="tag tag--ok">Lucro {pct(r.marginPct ?? 0)}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className="panel fin-recipe" aria-live="polite">
          {selected ? (
            <RecipeEditor key={selected.p.id} product={selected.p} lines={recipes[selected.p.id] ?? []} ingredients={ingredients} ing={ing} fixedPer={selected.p.isPizza ? fixedPer : 0} settings={{ ...settings, taxPct: taxOf(selected.p) }} onSaved={onSaved} />
          ) : (
            <p className="empty">Escolha um produto para montar a ficha técnica e ver o preço sugerido.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function RecipeEditor({ product, lines: initial, ingredients: fromServer, ing: ingServer, fixedPer, settings, onSaved }: { product: Prod; lines: RecipeLine[]; ingredients: Ingredient[]; ing: Map<string, Ingredient>; fixedPer: number; settings: FinanceSettings; onSaved: () => void }) {
  const [lines, setLines] = useState(initial);
  // insumos cadastrados à mão nesta tela, antes de a página recarregar
  const [extra, setExtra] = useState<Ingredient[]>([]);
  const ingredients = [...fromServer, ...extra.filter((e) => !ingServer.has(e.key))];
  const ing = new Map(ingredients.map((i) => [i.key, i]));
  const [newOpen, setNewOpen] = useState(false);
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [busy, setBusy] = useState(false);
  const cmv = lines.reduce((t, l) => t + (ing.get(l.key)?.costPerBase ?? 0) * l.qty, 0);
  const r = priceFor({ cmvCents: cmv, fixedPerUnitCents: fixedPer, feePct: settings.paymentFeePct, taxPct: settings.taxPct, profitPct: settings.profitPct, priceCents: product.priceCents });
  const promo = product.promoPriceCents ? priceFor({ cmvCents: cmv, fixedPerUnitCents: fixedPer, feePct: settings.paymentFeePct, taxPct: settings.taxPct, profitPct: settings.profitPct, priceCents: product.promoPriceCents }) : null;
  const unused = ingredients.filter((i) => !lines.some((l) => l.key === i.key));
  return (
    <>
      <h2>{product.name}</h2>
      <p className="muted">Quanto de cada insumo vai numa unidade deste produto. Para pizza meio a meio, cada sabor usa a sua ficha.</p>
      {lines.length === 0 && <p className="empty">Nenhum insumo ainda.</p>}
      <ul className="recipe-lines">
        {lines.map((l, k) => {
          const i = ing.get(l.key);
          return (
            <li key={l.key}>
              <span>{i?.name ?? "Insumo sem nota"}<small className="src-note">{i ? `${perBig(i.costPerBase, i.baseUnit)}, ${i.manual ? "preço informado em" : "nota de"} ${i.lastDate}` : "Esse insumo não aparece mais nas notas"}</small></span>
              <span className="nf-content">
                <label className="sr-only" htmlFor={`q-${l.key}`}>Quantidade de {i?.name}</label>
                <input id={`q-${l.key}`} className="input input--sm num" inputMode="decimal" value={String(l.qty).replace(".", ",")} onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); setLines(lines.map((x, j) => (j === k ? { ...x, qty: Number.isFinite(v) ? v : x.qty } : x))); }} />
                <span className="muted">{UNIT_LABEL[i?.baseUnit ?? "g"]}</span>
              </span>
              <span className="num r">{money(Math.round((i?.costPerBase ?? 0) * l.qty))}</span>
              <button type="button" className="btn btn--sm btn--ghost" aria-label={`Tirar ${i?.name}`} onClick={() => setLines(lines.filter((_, j) => j !== k))}>Tirar</button>
            </li>
          );
        })}
      </ul>
      {ingredients.length === 0 && (
        <p className="notice"><IconInfo size={18} /><span>Ainda não há insumos com preço. Lance o XML de uma nota de compra (aba Notas de compra) ou cadastre o insumo à mão aqui embaixo, com o preço que você pagou.</span></p>
      )}
      <div className="prod-actions">
        {unused.length > 0 && (
          <>
            <select aria-label="Insumo para adicionar" className="input" value={add} onChange={(e) => setAdd(e.target.value)}>
              <option value="">Adicionar insumo…</option>
              {unused.map((i) => <option key={i.key} value={i.key}>{i.name} ({perBig(i.costPerBase, i.baseUnit)})</option>)}
            </select>
            <button type="button" className="btn" disabled={!add} onClick={() => { setLines([...lines, { key: add, qty: ing.get(add)?.baseUnit === "un" ? 1 : 100 }]); setAdd(""); }}><IconPlus size={14} />Adicionar</button>
          </>
        )}
        {!newOpen && <button type="button" className="btn btn--ghost" onClick={() => setNewOpen(true)}>Cadastrar insumo à mão</button>}
      </div>
      {newOpen && (
        <ManualIngredient
          onCancel={() => setNewOpen(false)}
          onCreated={(i) => {
            setExtra([...extra, i]);
            setLines([...lines, { key: i.key, qty: i.baseUnit === "un" ? 1 : 100 }]);
            setNewOpen(false);
            onSaved();
          }}
        />
      )}
      <div className="result-list num fin-calc">
        <div><span>Insumos (CMV)</span><span>{money(Math.round(cmv))}</span></div>
        {fixedPer > 0 && <div><span>Custo fixo por pizza</span><span>{money(Math.round(fixedPer))}</span></div>}
        <div><span>Preço de hoje</span><span>{money(product.priceCents)}{r.marginPct !== null && r.status !== "sem_ficha" ? ` (lucro ${pct(r.marginPct)})` : ""}</span></div>
        {promo && promo.status !== "sem_ficha" && <div><span>Na promoção ({money(product.promoPriceCents!)})</span><span>lucro {pct(promo.marginPct ?? 0)}</span></div>}
        <div>
          <span>Preço sugerido para {pct(settings.profitPct)} de lucro</span>
          <span style={{ color: r.status === "abaixo" ? "var(--alert-ink)" : "var(--ok)" }}>{r.suggestedCents ? money(r.suggestedCents) : "adicione os insumos acima"}</span>
        </div>
      </div>
      {r.status === "abaixo" && <p className="notice notice--alert"><span>O preço de hoje dá {pct(r.marginPct ?? 0)} de lucro. Para chegar em {pct(settings.profitPct)}, o preço precisa ser pelo menos {money(r.suggestedCents ?? 0)}. Mude em Cardápio quando decidir.</span></p>}
      {r.status === "ok" && <p className="notice notice--ok"><span>O preço de hoje já dá pelo menos {pct(settings.profitPct)} de lucro.</span></p>}
      {msg.ok && <div className="notice notice--ok" role="status">{msg.ok}</div>}
      {msg.erro && <div className="notice notice--alert" role="alert">{msg.erro}</div>}
      <div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg({});
            try {
              await post("/api/financeiro/ficha", "PUT", { productId: product.id, lines: lines.filter((l) => l.qty > 0) });
              setMsg({ ok: "Ficha técnica salva." });
              onSaved();
            } catch (e) {
              setMsg({ erro: e instanceof Error ? e.message : "Não deu para salvar." });
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Salvando…" : "Salvar ficha técnica"}
        </button>
      </div>
    </>
  );
}

function IngredientsPanel({ ingredients, onSaved }: { ingredients: Ingredient[]; onSaved: () => void }) {
  const [edit, setEdit] = useState<Record<string, { name: string; contentQty: number; baseUnit: Ingredient["baseUnit"] }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className="panel">
      <h2>Insumos das notas</h2>
      <p className="muted">Cada produto comprado, com o preço da última nota. Se o custo por kg ou litro parecer errado, corrija quanto vem em cada embalagem.</p>
      {msg && <div className="notice notice--ok" role="status">{msg}</div>}
      <ul className="recipe-lines">
        {ingredients.map((i) => {
          const e = edit[i.key];
          return (
            <li key={i.key}>
              <span>{i.name}<small className="src-note">{i.supplier}, {i.lastDate}: {money(Math.round(i.lastUnitCents))} por {i.unit}</small></span>
              {e ? (
                <span className="nf-content">
                  <span className="muted">1 {i.unit} =</span>
                  <input aria-label={`Quanto vem em cada ${i.unit}`} className="input input--sm num" inputMode="decimal" value={String(e.contentQty).replace(".", ",")} onChange={(ev) => { const v = Number(ev.target.value.replace(",", ".")); if (Number.isFinite(v)) setEdit({ ...edit, [i.key]: { ...e, contentQty: v } }); }} />
                  <select aria-label="Unidade" className="input input--sm" value={e.baseUnit} onChange={(ev) => setEdit({ ...edit, [i.key]: { ...e, baseUnit: ev.target.value as Ingredient["baseUnit"] } })}>
                    <option value="g">g</option><option value="ml">ml</option><option value="un">un</option>
                  </select>
                </span>
              ) : (
                <span className="muted num">1 {i.unit} = {i.contentQty.toLocaleString("pt-BR")} {i.baseUnit}</span>
              )}
              <span className="num r">{perBig(i.costPerBase, i.baseUnit)}</span>
              {e ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={async () => {
                    try {
                      await post("/api/financeiro/insumos", "PUT", { key: i.key, ...e });
                      const next = { ...edit };
                      delete next[i.key];
                      setEdit(next);
                      setMsg(`${e.name} atualizado.`);
                      onSaved();
                    } catch (err) {
                      setMsg(err instanceof Error ? err.message : "Não deu para salvar.");
                    }
                  }}
                >
                  Salvar
                </button>
              ) : (
                <button type="button" className="btn btn--sm btn--ghost" onClick={() => setEdit({ ...edit, [i.key]: { name: i.name, contentQty: i.contentQty, baseUnit: i.baseUnit } })}>Corrigir</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Insumo sem nota: quanto pagou numa embalagem e quanto vem nela (ex.: R$ 89,90 por 2,5 kg de costela). */
function ManualIngredient({ onCancel, onCreated }: { onCancel: () => void; onCreated: (i: Ingredient) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState<"kg" | "g" | "L" | "ml" | "un">("kg");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Number(qty.replace(",", "."));
  const base = unit === "kg" || unit === "g" ? "g" : unit === "L" || unit === "ml" ? "ml" : "un";
  const contentQty = unit === "kg" || unit === "L" ? n * 1000 : n;
  return (
    <div className="manual-ing">
      <label className="field"><span>Nome do insumo</span><input className="input" value={name} placeholder="Ex.: Costela desfiada" onChange={(e) => setName(e.target.value)} /></label>
      <div className="manual-ing-row">
        <MoneyField label="Quanto pagou" cents={price} onChange={setPrice} />
        <label className="field">
          <span>Por quanto</span>
          <span className="nf-content">
            <input className="input input--sm num" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
            <select aria-label="Unidade" className="input input--sm" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
              <option value="kg">kg</option><option value="g">g</option><option value="L">L</option><option value="ml">ml</option><option value="un">un</option>
            </select>
          </span>
        </label>
      </div>
      {price > 0 && n > 0 && <small className="muted">Custo: {perBig(price / contentQty, base)}</small>}
      {err && <p className="field-error" role="alert">{err}</p>}
      <div className="prod-actions">
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy || !name.trim() || !(price > 0) || !(n > 0)}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await post("/api/financeiro/insumos", "POST", { name, priceCents: price, contentQty, baseUnit: base });
              onCreated({ key: r.key, name: name.trim(), supplier: "Cadastrado à mão", baseUnit: base, contentQty, unit: "UN", lastUnitCents: price, costPerBase: price / contentQty, lastDate: "hoje", categoryId: null, manual: true });
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Não deu para salvar.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Cadastrar e usar nesta ficha
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

function PctField({ label, hint, value, onChange }: { label: string; hint?: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value).replace(".", ","));
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-pct">
        <input className="input num" inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); const v = Number(e.target.value.replace(",", ".")); if (Number.isFinite(v) && v >= 0) onChange(v); }} />
        <span aria-hidden="true">%</span>
      </span>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}
