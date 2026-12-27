"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { IconChevron, IconInfo, IconUpload } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import { suggestCategory } from "@/lib/ncm";
import type { ExpenseCategory, MonthResult, PurchaseInvoice, PurchaseInvoiceItem } from "@/lib/types";

const SOURCE_LABEL: Record<PurchaseInvoiceItem["categorySource"], string> = {
  aprendida: "Aprendida",
  ncm: "Sugerida pelo código fiscal",
  loja: "Escolhida pela loja",
};

/** soma por categoria de uma nota: por item no XML, a nota inteira na foto */
function byCategory(inv: PurchaseInvoice): Record<string, number> {
  if (inv.source === "foto" || inv.items.length === 0) return inv.categoryId ? { [inv.categoryId]: inv.totalCents } : {};
  const out: Record<string, number> = {};
  for (const it of inv.items) out[it.categoryId] = (out[it.categoryId] ?? 0) + it.totalCents;
  return out;
}

export function FinanceView({ categories, invoices: initialInvoices, months }: { categories: ExpenseCategory[]; invoices: PurchaseInvoice[]; months: MonthResult[] }) {
  const [monthId, setMonthId] = useState(months[months.length - 1].month);
  const [invoices, setInvoices] = useState(initialInvoices);
  const [added, setAdded] = useState<string[]>([]);
  const [openRow, setOpenRow] = useState<string | null>("nf0");
  const [learnedMsg, setLearnedMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const isCurrent = monthId === months[months.length - 1].month;
  const m = months.find((x) => x.month === monthId)!;

  const totals = { ...m.purchasesByCategory };
  if (isCurrent)
    for (const inv of invoices.filter((i) => added.includes(i.id)))
      for (const [k, v] of Object.entries(byCategory(inv))) totals[k] = (totals[k] ?? 0) + v;
  const purchases = Object.values(totals).reduce((a, b) => a + b, 0);
  const result = m.salesCents - m.mpFeesCents - purchases - m.fixedCostsCents - m.couriersCents;
  const max = Math.max(...Object.values(totals), 1);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

  const setItemCategory = (invId: string, idx: number, categoryId: string) => {
    const item = invoices.find((i) => i.id === invId)!.items[idx];
    setInvoices(invoices.map((inv) => (inv.id !== invId ? inv : { ...inv, items: inv.items.map((it, k) => (k === idx ? { ...it, categoryId, categorySource: "loja" } : it)) })));
    setLearnedMsg(`“${item.description}” agora é ${catName(categoryId)}. As próximas notas com esse produto já vêm assim.`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Financeiro</h1>
          <p>Compras pelas notas fiscais, separadas por categoria item a item, mais custos fixos, motoboys e o resultado do mês.</p>
        </div>
        <div className="page-actions">
          <div className="seg" role="group" aria-label="Mês">
            {months.map((x) => (
              <button key={x.month} type="button" className="btn btn--ghost" aria-pressed={x.month === monthId} onClick={() => setMonthId(x.month)}>
                {x.label[0].toUpperCase() + x.label.slice(1)}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}><IconUpload />Lançar nota fiscal</button>
        </div>
      </div>

      <div className="grid-2">
        <section className="panel" aria-labelledby="res">
          <h2 id="res" style={{ marginBottom: 8 }}>Resultado de {m.label}</h2>
          <div className="result-list num">
            <div><span>Vendas no canal próprio</span><span>{money(m.salesCents)}</span></div>
            <div><span>Taxas do Mercado Pago</span><span>−{money(m.mpFeesCents)}</span></div>
            <div><span>Compras (notas fiscais)</span><span>−{money(purchases)}</span></div>
            <div><span>Custos fixos</span><span>−{money(m.fixedCostsCents)}</span></div>
            <div><span>Motoboys</span><span>−{money(m.couriersCents)}</span></div>
            <div><span>Resultado</span><span style={{ color: result < 0 ? "var(--alert-ink)" : "var(--ok)" }}>{result < 0 ? "−" : ""}{money(Math.abs(result))}</span></div>
          </div>
          <p className="notice" style={{ marginTop: 12 }}>
            <IconInfo size={18} />
            <span>Só o canal próprio. Vendas do iFood e da 99Food entram quando as integrações ficarem prontas.</span>
          </p>
        </section>

        <section className="panel" aria-labelledby="cats" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <h2 id="cats">Compras por categoria</h2>
            <span className="muted num" style={{ fontSize: "var(--t-sm)" }}>Total {money(purchases)}</span>
          </div>
          <div className="bars">
            {Object.entries(totals)
              .sort((a, b) => b[1] - a[1])
              .map(([id, v]) => (
                <div className="bar" key={id}>
                  <span>{catName(id)}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ display: "block", transform: `scaleX(${v / max})` }} /></span>
                  <span className="num">{money(v)} <small className="muted">{Math.round((v / purchases) * 100)}%</small></span>
                </div>
              ))}
          </div>
        </section>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="nfs">
        <div>
          <h2 id="nfs" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Últimas notas lançadas</h2>
          <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
            Pelo XML, cada item ganha a sua categoria: uma nota de atacado com queijo, refrigerante e caixa divide o valor entre as três. Abra a nota para conferir ou trocar.
          </p>
        </div>
        {learnedMsg && <div className="notice notice--ok" role="status">{learnedMsg}</div>}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Data</th><th>Fornecedor</th><th>Categorias</th><th className="r">Valor</th><th>Origem</th></tr>
            </thead>
            <tbody>
              {invoices.map((n) => {
                const cats = Object.keys(byCategory(n));
                const expandable = n.source === "xml";
                const isOpen = openRow === n.id;
                return (
                  <Fragment key={n.id}>
                    <tr>
                      <td className="num">{n.date}</td>
                      <td>
                        {expandable ? (
                          <button type="button" className="row-toggle" aria-expanded={isOpen} onClick={() => setOpenRow(isOpen ? null : n.id)}>
                            <IconChevron size={14} />
                            {n.supplier}
                            <span className="muted">{n.items.length} {n.items.length === 1 ? "item" : "itens"}</span>
                          </button>
                        ) : (
                          n.supplier
                        )}
                      </td>
                      <td>
                        {n.source === "foto" ? (
                          <>
                            <label className="sr-only" htmlFor={`cat-${n.id}`}>Categoria da nota de {n.supplier}</label>
                            <select id={`cat-${n.id}`} className="input" style={{ minHeight: 30, maxWidth: 220 }} value={n.categoryId} onChange={(e) => setInvoices(invoices.map((x) => (x.id === n.id ? { ...x, categoryId: e.target.value } : x)))}>
                              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </>
                        ) : cats.length === 1 ? (
                          catName(cats[0])
                        ) : (
                          <span className="cat-chips">{cats.map((c) => <span key={c} className="tag tag--muted">{catName(c)}</span>)}</span>
                        )}
                      </td>
                      <td className="r">{money(n.totalCents)}</td>
                      <td>{n.source === "xml" ? "XML" : <span title="Nota por foto não tem os itens: vai inteira numa categoria">Foto, sem itens</span>}</td>
                    </tr>
                    {expandable && isOpen && (
                      <tr className="items-row">
                        <td />
                        <td colSpan={4}>
                          <table className="table table--inner">
                            <thead>
                              <tr><th>Item da nota</th><th>Código fiscal (NCM)</th><th>Categoria</th><th className="r">Valor</th></tr>
                            </thead>
                            <tbody>
                              {n.items.map((it, k) => (
                                <tr key={k}>
                                  <td>{it.description}</td>
                                  <td className="num muted">{it.ncm}</td>
                                  <td>
                                    <label className="sr-only" htmlFor={`it-${n.id}-${k}`}>Categoria de {it.description}</label>
                                    <select id={`it-${n.id}-${k}`} className="input" style={{ minHeight: 30, maxWidth: 220 }} value={it.categoryId} onChange={(e) => setItemCategory(n.id, k, e.target.value)}>
                                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                    <small className="src-note">{SOURCE_LABEL[it.categorySource]}</small>
                                  </td>
                                  <td className="r">{money(it.totalCents)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <InvoiceDialog
        open={open}
        categories={categories}
        onClose={() => setOpen(false)}
        onAdd={(inv) => {
          setInvoices([inv, ...invoices]);
          setAdded([...added, inv.id]);
          setOpenRow(inv.source === "xml" ? inv.id : openRow);
          setMonthId(months[months.length - 1].month);
          setLearnedMsg(null);
          setOpen(false);
        }}
      />
    </>
  );
}

/** Itens de exemplo lidos de um XML de atacado. No sistema real vêm do arquivo da NF-e. */
const SAMPLE_XML = {
  supplier: "Atacado Exemplo",
  cnpj: "00.000.000/0001-00",
  items: [
    { description: "Queijo mussarela peça 4kg", ncm: "04069010", totalCents: 31000, learned: "queijos" },
    { description: "Farinha tipo 00 25kg", ncm: "11010010", totalCents: 18500, learned: null },
    { description: "Guaraná 2L fardo 6", ncm: "22021000", totalCents: 9600, learned: "bebidas" },
    { description: "Caixa pizza 35cm pct 50", ncm: "48191000", totalCents: 12000, learned: null },
    { description: "Orégano 500g", ncm: "09109900", totalCents: 2400, learned: null },
  ],
};

function InvoiceDialog({ open, categories, onClose, onAdd }: { open: boolean; categories: ExpenseCategory[]; onClose: () => void; onAdd: (i: PurchaseInvoice) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"none" | "xml" | "foto">("none");
  const [file, setFile] = useState<string | null>(null);
  const [items, setItems] = useState<PurchaseInvoiceItem[]>([]);
  const [supplier, setSupplier] = useState("");
  const [cat, setCat] = useState(categories[0].id);
  const [total, setTotal] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);

  const reset = () => {
    setMode("none");
    setFile(null);
    setItems([]);
    setSupplier("");
    setTotal(0);
  };
  const missing = items.filter((i) => !i.categoryId).length;
  const ok = mode === "xml" ? items.length > 0 && missing === 0 : mode === "foto" ? supplier.trim() !== "" && total > 0 : false;
  const xmlTotal = items.reduce((t, i) => t + i.totalCents, 0);

  return (
    <dialog ref={ref} className="modal modal--wide" onClose={() => { reset(); onClose(); }} aria-labelledby="nf-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          seq.current += 1;
          const id = `nf-nova-${seq.current}`;
          onAdd(
            mode === "xml"
              ? { id, date: "27/12", supplier: SAMPLE_XML.supplier, supplierCnpj: SAMPLE_XML.cnpj, totalCents: xmlTotal, source: "xml", items }
              : { id, date: "27/12", supplier: supplier.trim(), totalCents: total, source: "foto", items: [], categoryId: cat },
          );
          reset();
        }}
      >
        <div className="modal-head">
          <h2 id="nf-title">Lançar nota fiscal</h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Fechar</button>
        </div>
        <div className="modal-body">
          <label className="drop">
            <IconUpload size={20} />
            {file ? <strong>{file}</strong> : <span><strong>Envie o XML</strong> ou uma foto da nota</span>}
            <span className="muted" style={{ fontSize: "var(--t-xs)" }}>Com o XML, cada item vem com a categoria sugerida. Com a foto, a nota vai inteira numa categoria.</span>
            <input
              type="file"
              accept=".xml,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setFile(f.name);
                if (f.name.toLowerCase().endsWith(".xml")) {
                  setMode("xml");
                  setItems(
                    SAMPLE_XML.items.map((i) => {
                      const sug = i.learned ?? suggestCategory(i.ncm);
                      return {
                        description: i.description, ncm: i.ncm, totalCents: i.totalCents,
                        categoryId: sug ?? "",
                        categorySource: i.learned ? "aprendida" : "ncm",
                      };
                    }),
                  );
                } else {
                  setMode("foto");
                }
              }}
            />
          </label>

          {mode === "xml" && (
            <>
              <p style={{ fontSize: "var(--t-sm)" }}>
                <strong>{SAMPLE_XML.supplier}</strong> <span className="muted num">CNPJ {SAMPLE_XML.cnpj}, {items.length} itens, {money(xmlTotal)}</span>
              </p>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Item</th><th>Categoria</th><th className="r">Valor</th></tr></thead>
                  <tbody>
                    {items.map((it, k) => (
                      <tr key={k}>
                        <td>{it.description}<small className="src-note num">NCM {it.ncm}</small></td>
                        <td>
                          <label className="sr-only" htmlFor={`new-${k}`}>Categoria de {it.description}</label>
                          <select
                            id={`new-${k}`}
                            className="input"
                            style={{ minHeight: 30 }}
                            value={it.categoryId}
                            aria-invalid={!it.categoryId || undefined}
                            onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, categoryId: e.target.value, categorySource: "loja" } : x)))}
                          >
                            <option value="" disabled>Escolha a categoria</option>
                            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          <small className="src-note">{it.categoryId ? SOURCE_LABEL[it.categorySource] : "Sem sugestão: escolha uma vez e fica aprendido"}</small>
                        </td>
                        <td className="r">{money(it.totalCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {missing > 0 && <p className="field-error">Falta escolher a categoria de {missing} {missing === 1 ? "item" : "itens"}.</p>}
            </>
          )}

          {mode === "foto" && (
            <>
              <div className="notice"><IconInfo size={18} /><span>Nota por foto não traz os itens. Ela entra inteira numa categoria; se for de atacado, prefira o XML.</span></div>
              <label className="field">
                <span>Fornecedor</span>
                <input className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
              </label>
              <div className="row-2">
                <label className="field">
                  <span>Categoria</span>
                  <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <MoneyField key={file ?? "nf"} label="Valor da nota" cents={total} onChange={setTotal} />
              </div>
            </>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn--primary" disabled={!ok}>Lançar nota</button>
        </div>
      </form>
    </dialog>
  );
}
