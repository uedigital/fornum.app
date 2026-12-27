"use client";

import { useState } from "react";
import Link from "next/link";
import { IconGrip, IconImage, IconPlus } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import type { Category, ComboRule, ComplementGroup, Crust, PizzaRules, Product } from "@/lib/types";

export function MenuEditor(props: { categories: Category[]; products: Product[]; complements: ComplementGroup[]; pizzaRules: PizzaRules; storeSlug: string }) {
  const [tab, setTab] = useState<"produtos" | "regras">("produtos");
  const [rules, setRules] = useState(props.pizzaRules);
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
    const p: Product = { id: `novo-${Date.now()}`, categoryId: catId, name: "", description: "", priceCents: 0, promoPriceCents: null, available: true, isPizza: !["bebidas", "combos"].includes(catId),
      ...(catId === "combos" ? { combo: { pizzas: 2, flavorCategoryIds: ["classicas"], drinks: 1, drinkProductIds: [] } } : {}) };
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
          <div className="seg" role="group" aria-label="O que editar">
            <button type="button" className="btn btn--ghost" aria-pressed={tab === "produtos"} onClick={() => setTab("produtos")}>Produtos</button>
            <button type="button" className="btn btn--ghost" aria-pressed={tab === "regras"} onClick={() => setTab("regras")}>Sabores e bordas</button>
          </div>
          <Link className="btn" href={`/c/${props.storeSlug}`}>Ver como o cliente vê</Link>
          {tab === "produtos" && <button type="button" className="btn btn--primary" onClick={newProduct}><IconPlus />Novo produto</button>}
        </div>
      </div>

      {tab === "regras" ? (
        <PizzaRulesPanel rules={rules} onChange={setRules} />
      ) : (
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
                <p className="notice">
                  <span>
                    <strong>Sabores e bordas seguem as regras da pizza:</strong>{" "}
                    {rules.maxFlavors === 1 ? "só pizza inteira" : `até ${rules.maxFlavors} sabores, cobrando ${rules.pricing === "mais_cara" ? "pelo mais caro" : "pela média"}`},{" "}
                    {rules.crusts.filter((c) => c.active).length} {rules.crusts.filter((c) => c.active).length === 1 ? "borda" : "bordas"} no cardápio.{" "}
                    <button type="button" className="link-btn" onClick={() => setTab("regras")}>Mudar</button>
                  </span>
                </p>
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
            {draft.categoryId === "combos" && <ComboFields draft={draft} setDraft={setDraft} categories={cats} products={products} />}
            {savedMsg && <div className="notice notice--ok" role="status">{savedMsg}</div>}
            <button type="submit" className="btn btn--primary" disabled={nameMissing}>
              Salvar {draft.name || "produto"}
            </button>
          </form>
        ) : (
          <div className="panel empty">Escolha um produto para editar.</div>
        )}
      </div>
      )}
    </>
  );
}

function PizzaRulesPanel({ rules, onChange }: { rules: PizzaRules; onChange: (r: PizzaRules) => void }) {
  const [saved, setSaved] = useState(true);
  const set = (r: PizzaRules) => {
    onChange(r);
    setSaved(false);
  };
  const setCrust = (id: string, patch: Partial<Crust>) => set({ ...rules, crusts: rules.crusts.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  return (
    <div className="rules">
      <section className="panel rules-block" aria-labelledby="sab">
        <h2 id="sab">Sabores por pizza</h2>
        <p className="muted">Quantos sabores o cliente pode juntar numa pizza. Vale para todas as pizzas e para as pizzas dos combos.</p>
        <div className="seg" role="group" aria-label="Máximo de sabores por pizza">
          {[1, 2, 3, 4].map((n) => (
            <button key={n} type="button" className="btn btn--ghost" aria-pressed={rules.maxFlavors === n} onClick={() => set({ ...rules, maxFlavors: n })}>
              {n === 1 ? "Só inteira" : `Até ${n}`}
            </button>
          ))}
        </div>
        {rules.maxFlavors > 1 && (
          <fieldset className="rules-radio">
            <legend>Preço da pizza com mais de um sabor</legend>
            <label className="check">
              <input type="radio" name="pricing" checked={rules.pricing === "mais_cara"} onChange={() => set({ ...rules, pricing: "mais_cara" })} />
              <span>Pelo sabor mais caro<small>Meia Marguerita (R$ 45) e meia Diávola (R$ 59) sai R$ 59.</small></span>
            </label>
            <label className="check">
              <input type="radio" name="pricing" checked={rules.pricing === "media"} onChange={() => set({ ...rules, pricing: "media" })} />
              <span>Pela média dos sabores<small>Meia Marguerita (R$ 45) e meia Diávola (R$ 59) sai R$ 52.</small></span>
            </label>
          </fieldset>
        )}
      </section>

      <section className="panel rules-block" aria-labelledby="bor">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 id="bor">Bordas recheadas</h2>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => set({ ...rules, crusts: [...rules.crusts, { id: `borda-${rules.crusts.length + 1}`, name: "", priceCents: 1000, active: true }] })}
          >
            <IconPlus size={14} />Nova borda
          </button>
        </div>
        <p className="muted">Bordas ligadas aparecem como opção em toda pizza. Para não oferecer borda nenhuma, desligue todas.</p>
        {rules.crusts.length === 0 ? (
          <p className="empty">Nenhuma borda cadastrada. O cliente não vê a opção de borda.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Borda</th><th className="r">Preço</th><th>No cardápio</th><th><span className="sr-only">Remover</span></th></tr></thead>
              <tbody>
                {rules.crusts.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <label className="sr-only" htmlFor={`b-${c.id}`}>Nome da borda</label>
                      <input id={`b-${c.id}`} className="input" placeholder="Ex.: Catupiry" value={c.name} aria-invalid={!c.name.trim() || undefined} onChange={(e) => setCrust(c.id, { name: e.target.value })} />
                    </td>
                    <td className="r" style={{ width: 150 }}>
                      <MoneyField label={`Preço da borda ${c.name}`} hideLabel cents={c.priceCents} onChange={(v) => setCrust(c.id, { priceCents: v })} />
                    </td>
                    <td>
                      <button type="button" role="switch" aria-checked={c.active} className="switch" onClick={() => setCrust(c.id, { active: !c.active })}>
                        <span className="switch-track"><span className="switch-knob" /></span>
                        {c.active ? "Aparece" : "Escondida"}
                      </button>
                    </td>
                    <td className="r">
                      <button type="button" className="btn btn--sm btn--ghost" onClick={() => set({ ...rules, crusts: rules.crusts.filter((x) => x.id !== c.id) })} aria-label={`Remover a borda ${c.name}`}>
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="rules-save">
        <button type="button" className="btn btn--primary" disabled={saved || rules.crusts.some((c) => !c.name.trim())} onClick={() => setSaved(true)}>
          {saved ? "Regras salvas" : "Salvar regras da pizza"}
        </button>
        {rules.crusts.some((c) => !c.name.trim()) && <span className="field-error">Dê um nome para cada borda.</span>}
      </div>
    </div>
  );
}

function ComboFields({ draft, setDraft, categories, products }: { draft: Product; setDraft: (p: Product) => void; categories: Category[]; products: Product[] }) {
  const combo: ComboRule = draft.combo ?? { pizzas: 2, flavorCategoryIds: ["classicas"], drinks: 1, drinkProductIds: [] };
  const set = (patch: Partial<ComboRule>) => setDraft({ ...draft, isPizza: false, combo: { ...combo, ...patch } });
  const pizzaCats = categories.filter((c) => !["combos", "bebidas"].includes(c.id));
  const drinks = products.filter((p) => p.categoryId === "bebidas");
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <div className="combo-fields">
      <div className="row-2">
        <label className="field">
          <span>Quantas pizzas</span>
          <select className="input" value={combo.pizzas} onChange={(e) => set({ pizzas: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Quantas bebidas</span>
          <select className="input" value={combo.drinks} onChange={(e) => set({ drinks: Number(e.target.value) })}>
            {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="rules-radio">
        <legend>Sabores que o cliente pode escolher</legend>
        {pizzaCats.map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={combo.flavorCategoryIds.includes(c.id)} onChange={() => set({ flavorCategoryIds: toggle(combo.flavorCategoryIds, c.id) })} />
            <span>{c.name}</span>
          </label>
        ))}
        {combo.flavorCategoryIds.length === 0 && <span className="field-error">Escolha pelo menos uma categoria de sabores.</span>}
      </fieldset>
      {combo.drinks > 0 && (
        <fieldset className="rules-radio">
          <legend>Bebidas que entram no combo</legend>
          {drinks.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={combo.drinkProductIds.includes(d.id)} onChange={() => set({ drinkProductIds: toggle(combo.drinkProductIds, d.id) })} />
              <span>{d.name}</span>
            </label>
          ))}
          {combo.drinkProductIds.length === 0 && <span className="field-error">Escolha pelo menos uma bebida.</span>}
        </fieldset>
      )}
      <p className="muted" style={{ fontSize: "var(--t-xs)" }}>Cada pizza do combo segue as regras da pizza: até o máximo de sabores e borda recheada cobrada à parte.</p>
    </div>
  );
}
