"use client";

import { useEffect, useRef, useState } from "react";
import { IconInfo, IconUpload } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import type { ExpenseCategory, MonthResult, PurchaseInvoice } from "@/lib/types";

export function FinanceView({ categories, invoices: initialInvoices, months }: { categories: ExpenseCategory[]; invoices: PurchaseInvoice[]; months: MonthResult[] }) {
  const [monthId, setMonthId] = useState(months[months.length - 1].month);
  const [invoices, setInvoices] = useState(initialInvoices);
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const isCurrent = monthId === months[months.length - 1].month;
  const m = months.find((x) => x.month === monthId)!;

  const byCat = { ...m.purchasesByCategory };
  if (isCurrent) for (const [k, v] of Object.entries(extra)) byCat[k] = (byCat[k] ?? 0) + v;
  const purchases = Object.values(byCat).reduce((a, b) => a + b, 0);
  const result = m.salesCents - m.mpFeesCents - purchases - m.fixedCostsCents - m.couriersCents;
  const max = Math.max(...Object.values(byCat));
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Financeiro</h1>
          <p>Notas fiscais de compra por categoria, custos fixos, motoboys e o resultado do mês.</p>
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
            {Object.entries(byCat)
              .sort((a, b) => b[1] - a[1])
              .map(([id, v]) => (
                <div className="bar" key={id}>
                  <span>{catName(id)}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ display: "block", transform: `scaleX(${v / max})` }} /></span>
                  <span className="num">{money(v)}</span>
                </div>
              ))}
          </div>
        </section>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="nfs">
        <div>
          <h2 id="nfs" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Últimas notas lançadas</h2>
          <p className="muted" style={{ fontSize: "var(--t-sm)" }}>Lance pelo XML da nota ou por foto; a categoria vem do fornecedor e pode ser trocada.</p>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Data</th><th>Fornecedor</th><th>Categoria</th><th className="r">Valor</th><th>Arquivo</th></tr>
            </thead>
            <tbody>
              {invoices.map((n) => (
                <tr key={n.id}>
                  <td className="num">{n.date}</td>
                  <td>{n.supplier}</td>
                  <td>
                    <label className="sr-only" htmlFor={`cat-${n.id}`}>Categoria da nota de {n.supplier}</label>
                    <select id={`cat-${n.id}`} className="input" style={{ minHeight: 30, maxWidth: 220 }} value={n.categoryId} onChange={(e) => setInvoices(invoices.map((x) => (x.id === n.id ? { ...x, categoryId: e.target.value } : x)))}>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td className="r">{money(n.totalCents)}</td>
                  <td><a href="#" onClick={(e) => e.preventDefault()}>{n.source === "xml" ? "XML" : "Foto"}</a></td>
                </tr>
              ))}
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
          setExtra({ ...extra, [inv.categoryId]: (extra[inv.categoryId] ?? 0) + inv.totalCents });
          setMonthId(months[months.length - 1].month);
          setOpen(false);
        }}
      />
    </>
  );
}

function InvoiceDialog({ open, categories, onClose, onAdd }: { open: boolean; categories: ExpenseCategory[]; onClose: () => void; onAdd: (i: PurchaseInvoice) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<string | null>(null);
  const [supplier, setSupplier] = useState("");
  const [cat, setCat] = useState(categories[0].id);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  const ok = supplier.trim() && total > 0;
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="nf-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onAdd({ id: `nf-${Date.now()}`, date: "26/12", supplier: supplier.trim(), categoryId: cat, totalCents: total, source: file?.endsWith(".xml") ? "xml" : "foto" });
          setSupplier("");
          setTotal(0);
          setFile(null);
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
            <span className="muted" style={{ fontSize: "var(--t-xs)" }}>Com o XML, fornecedor, valor e data vêm preenchidos.</span>
            <input
              type="file"
              accept=".xml,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setFile(f.name);
                if (f.name.endsWith(".xml")) {
                  setSupplier("Laticínios Serra");
                  setTotal(64000);
                }
              }}
            />
          </label>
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
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn--primary" disabled={!ok}>Lançar nota</button>
        </div>
      </form>
    </dialog>
  );
}
