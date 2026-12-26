"use client";

import { useState } from "react";
import Link from "next/link";
import { IconGrip, IconImage, IconPlus } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import type { Category, ComplementGroup, Product } from "@/lib/types";

export function MenuEditor(props: { categories: Category[]; products: Product[]; complements: ComplementGroup[]; storeSlug: string }) {
  const [cats, setCats] = useState(props.categories);
  const [products, setProducts] = useState(props.products);
  const [catId, setCatId] = useState(props.categories[0].id);
  const [prodId, setProdId] = useState<string | null>("marguerita");
  const [draft, setDraft] = useState<Product | null>(props.products.find((p) => p.id === "marguerita") ?? null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const inCat = products.filter((p) => p.categoryId === catId);
  const cat = cats.find((c) => c.id === catId)!;

  const pick = (p: Product) => {
    setProdId(p.id);
    setDraft({ ...p });
    setSavedMsg(null);
  };
  const newProduct = () => {
    const p: Product = { id: `novo-${Date.now()}`, categoryId: catId, name: "", description: "", priceCents: 0, promoPriceCents: null, available: true, isPizza: catId !== "bebidas" };
    setProdId(p.id);
    setDraft(p);
    setSavedMsg(null);
  };
  const save = () => {
    if (!draft || !draft.name.trim()) return;
    setProducts((ps) => (ps.some((p) => p.id === draft.id) ? ps.map((p) => (p.id === draft.id ? draft : p)) : [...ps, draft]));
    setSavedMsg(`${draft.name} salvo. Já aparece assim no cardápio do cliente.`);
  };
  const toggle = (id: string) => {
    setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, available: !p.available } : p)));
    if (draft?.id === id) setDraft({ ...draft, available: !draft.available });
  };
  const move = (from: string, to: string) => {
    if (from === to) return;
    const list = [...cats];
    const fi = list.findIndex((c) => c.id === from);
    const ti = list.findIndex((c) => c.id === to);
    const [item] = list.splice(fi, 1);
    list.splice(ti, 0, item);
    setCats(list.map((c, i) => ({ ...c, position: i + 1 })));
  };
  const nameMissing = draft !== null && !draft.name.trim();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cardápio</h1>
          <p>Categorias, produtos e regras da pizza. O que muda aqui aparece na hora no cardápio do cliente.</p>
        </div>
        <div className="page-actions">
          <Link className="btn" href={`/c/${props.storeSlug}`}>Ver como o cliente vê</Link>
          <button type="button" className="btn btn--primary" onClick={newProduct}><IconPlus />Novo produto</button>
        </div>
      </div>

      <div className="editor">
        <nav className="panel cats" aria-label="Categorias">
          <div className="cats-head">
            <h2>Categorias</h2>
            <button type="button" className="btn btn--ghost btn--sm"><IconPlus size={14} />Nova</button>
          </div>
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`cat${dragging === c.id ? " dragging" : ""}`}
              aria-current={c.id === catId || undefined}
              draggable
              onDragStart={() => setDragging(c.id)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dragging && move(dragging, c.id)}
              onClick={() => setCatId(c.id)}
            >
              <IconGrip size={14} />
              {c.name}
              <span className="n num">{products.filter((p) => p.categoryId === c.id).length}</span>
            </button>
          ))}
          <p className="muted" style={{ fontSize: "var(--t-xs)", padding: "8px 10px 4px" }}>Arraste para mudar a ordem no cardápio.</p>
        </nav>

        <section aria-labelledby="cat-title" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div>
            <h2 id="cat-title" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>{cat.name}</h2>
            <p className="muted" style={{ fontSize: "var(--t-sm)" }}>{inCat.length} produtos</p>
          </div>
          {inCat.length === 0 ? (
            <div className="panel empty">Categoria vazia. Ela não aparece no cardápio até ter um produto.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th className="r">Preço</th>
                    <th className="r">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {inCat.map((p) => (
                    <tr key={p.id} className="prod-row" aria-selected={p.id === prodId} onClick={() => pick(p)}>
                      <td>
                        <button type="button" className="btn btn--ghost btn--sm" style={{ paddingLeft: 0, fontSize: "var(--t-sm)" }} onClick={() => pick(p)}>
                          {p.name}
                        </button>
                      </td>
                      <td className="r">
                        {p.promoPriceCents !== null ? (
                          <>
                            <span className="strike">{money(p.priceCents)}</span>
                            {money(p.promoPriceCents)}
                          </>
                        ) : (
                          money(p.priceCents)
                        )}
                      </td>
                      <td className="r">
                        <button
                          type="button"
                          className={`tag ${p.available ? "tag--ok" : "tag--alert"}`}
                          style={{ marginLeft: "auto", cursor: "pointer" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(p.id);
                          }}
                          aria-label={`${p.name}: ${p.available ? "disponível, marcar em falta" : "em falta, marcar disponível"}`}
                        >
                          {p.available ? "Disponível" : "Em falta"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {draft ? (
          <form
            className="panel editor-form"
            aria-labelledby="edit-title"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 id="edit-title">{draft.name || "Novo produto"}</h2>
              <span className={`tag ${draft.available ? "tag--ok" : "tag--alert"}`}>{draft.available ? "Disponível" : "Em falta"}</span>
            </div>
            <label className="photo">
              <IconImage size={18} />
              Foto do produto
              <input type="file" accept="image/*" className="sr-only" />
            </label>
            <label className="field">
              <span>Nome</span>
              <input className="input" value={draft.name} aria-invalid={nameMissing || undefined} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              {nameMissing && <span className="field-error">O produto precisa de um nome.</span>}
            </label>
            <label className="field">
              <span>Descrição</span>
              <textarea className="input" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </label>
            <div className="row-2">
              <MoneyField key={`p-${draft.id}`} label="Preço" cents={draft.priceCents} onChange={(c) => setDraft({ ...draft, priceCents: c })} />
              <MoneyField
                key={`pp-${draft.id}`}
                label="Preço promocional"
                cents={draft.promoPriceCents ?? 0}
                onChange={(c) => setDraft({ ...draft, promoPriceCents: c > 0 ? c : null })}
              />
            </div>
            {draft.isPizza && (
              <>
                <label className="check">
                  <input type="checkbox" defaultChecked />
                  <span>
                    Pizza meia a meia
                    <small>Pode ser metade de outra pizza. Preço pela metade mais cara; a regra vale para todas as pizzas.</small>
                  </span>
                </label>
                <div className="field">
                  <span>Complementos</span>
                  <ul className="complement-list">
                    {props.complements.map((g) => (
                      <li key={g.id}>
                        {g.name}
                        <span className="muted">{g.options.length} opções</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
            {savedMsg && <div className="notice notice--ok" role="status">{savedMsg}</div>}
            <button type="submit" className="btn btn--primary" disabled={nameMissing}>
              Salvar {draft.name || "produto"}
            </button>
          </form>
        ) : (
          <div className="panel empty">Escolha um produto para editar.</div>
        )}
      </div>
    </>
  );
}
