"use client";

import { useState } from "react";
import Link from "next/link";
import { IconGrip, IconImage, IconPlus } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import type { Category, ComboRule, ComplementGroup, Crust, PizzaRules, Product } from "@/lib/types";

export function MenuEditor(props: { categories: Category[]; products: Product[]; complements: ComplementGroup[]; pizzaRules: PizzaRules; storeSlug: string; canEdit?: boolean }) {
  // Gerente: só marca disponível ou em falta. Preços, itens e regras ficam com o Administrador.
  const canEdit = props.canEdit ?? true;
  const [tab, setTab] = useState<"produtos" | "regras">("produtos");
  const [rules, setRules] = useState(props.pizzaRules);
  const [cats, setCats] = useState(props.categories);
  const [products, setProducts] = useState(props.products);
  const [catId, setCatId] = useState(props.categories[0].id);
  const [prodId, setProdId] = useState<string | null>("marguerita");
  const [draft, setDraft] = useState<Product | null>(props.products.find((p) => p.id === "marguerita") ?? null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Grava o cardápio inteiro no servidor. Gerente só tem o disponível / em falta gravado. */
  const persist = async (next: { cats?: Category[]; products?: Product[]; rules?: PizzaRules }) => {
    setError(null);
    const cardapio = { categories: next.cats ?? cats, products: next.products ?? products, complements: props.complements, pizzaRules: next.rules ?? rules };
    try {
      const res = await fetch("/api/cardapio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: props.storeSlug, cardapio }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.erro ?? "Não foi possível salvar.");
      return true;
    } catch (e) {
      setError(`${e instanceof Error ? e.message : "Não foi possível salvar."} A mudança ainda não chegou ao cardápio do cliente.`);
      return false;
    }
  };

  const inCat = products.filter((p) => p.categoryId === catId);
  const cat = cats.find((c) => c.id === catId)!;

  const pick = (p: Product) => {
    setProdId(p.id);
    setDraft({ ...p });
    setSavedMsg(null);
  };
  const newProduct = () => {
    const p: Product = { id: `novo-${Date.now()}`, categoryId: catId, name: "", description: "", priceCents: 0, promoPriceCents: null, available: true, isPizza: !["bebidas", "combos"].includes(catId),
      complementGroupIds: catId === "bebidas" || catId === "combos" ? [] : ["refri"],
      ...(catId === "combos" ? { combo: { pizzas: 2, flavorOptions: [], drinks: 0, drinkOptions: [] } } : {}) };
    setProdId(p.id);
    setDraft(p);
    setSavedMsg(null);
  };
  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    const next = products.some((p) => p.id === draft.id) ? products.map((p) => (p.id === draft.id ? draft : p)) : [...products, draft];
    setProducts(next);
    setSavedMsg(null);
    if (await persist({ products: next })) setSavedMsg(`${draft.name} salvo. Já aparece assim no cardápio do cliente.`);
  };
  const toggle = (id: string) => {
    const next = products.map((p) => (p.id === id ? { ...p, available: !p.available } : p));
    setProducts(next);
    if (draft?.id === id) setDraft({ ...draft, available: !draft.available });
    void persist({ products: next });
  };
  const move = (from: string, to: string) => {
    if (from === to) return;
    const list = [...cats];
    const fi = list.findIndex((c) => c.id === from);
    const ti = list.findIndex((c) => c.id === to);
    const [item] = list.splice(fi, 1);
    list.splice(ti, 0, item);
    const next = list.map((c, i) => ({ ...c, position: i + 1 }));
    setCats(next);
    void persist({ cats: next });
  };
  const nameMissing = draft !== null && !draft.name.trim();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cardápio</h1>
          <p>
            {canEdit
              ? "Categorias, produtos e regras da pizza. O que muda aqui aparece na hora no cardápio do cliente."
              : "Marque o que acabou como Em falta e volte para Disponível quando repor. Preços, itens e adicionais só o Administrador muda."}
          </p>
        </div>
        <div className="page-actions">
          <div className="seg" role="group" aria-label="O que editar">
            <button type="button" className="btn btn--ghost" aria-pressed={tab === "produtos"} onClick={() => setTab("produtos")}>Produtos</button>
            {canEdit && <button type="button" className="btn btn--ghost" aria-pressed={tab === "regras"} onClick={() => setTab("regras")}>Sabores e bordas</button>}
          </div>
          {canEdit && <Link className="btn" href={`/c/${props.storeSlug}`}>Ver como o cliente vê</Link>}
          {tab === "produtos" && canEdit && <button type="button" className="btn btn--primary" onClick={newProduct}><IconPlus />Novo produto</button>}
        </div>
      </div>

      {error && <div className="notice notice--alert" role="alert">{error}</div>}
      {tab === "regras" ? (
        <PizzaRulesPanel rules={rules} onChange={setRules} onSave={(r) => persist({ rules: r })} />
      ) : (
      <div className="editor">
        <nav className="panel cats" aria-label="Categorias">
          <div className="cats-head">
            <h2>Categorias</h2>
            {canEdit && <button type="button" className="btn btn--ghost btn--sm"><IconPlus size={14} />Nova</button>}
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
                        <button type="button" className="cell-link" onClick={() => pick(p)}>
                          {p.name}
                        </button>
                      </td>
                      <td className="r price-stack">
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
            {!canEdit && (
              <>
                <p className="notice"><span>Você pode deixar este item <strong>em falta</strong> ou <strong>disponível</strong>. O resto só o Administrador muda.</span></p>
                <button type="button" className={`btn ${draft.available ? "btn--ghost" : "btn--primary"}`} onClick={() => toggle(draft.id)}>
                  {draft.available ? "Marcar em falta" : "Marcar disponível"}
                </button>
              </>
            )}
            <fieldset className="plain-fieldset" disabled={!canEdit}>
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

              </>
            )}
            {draft.categoryId !== "bebidas" && (
              <fieldset className="rules-radio">
                <legend>Adicionais neste produto</legend>
                {props.complements.map((g) => (
                  <label key={g.id} className="check">
                    <input
                      type="checkbox"
                      checked={draft.complementGroupIds.includes(g.id)}
                      onChange={() =>
                        setDraft({
                          ...draft,
                          complementGroupIds: draft.complementGroupIds.includes(g.id) ? draft.complementGroupIds.filter((x) => x !== g.id) : [...draft.complementGroupIds, g.id],
                        })
                      }
                    />
                    <span>{g.name}<small>{g.options.length} opções, cliente marca até {g.max}: {g.options.map((o) => o.name.replace(/^Pote de 70 ml de |^Extra de |^Porção de /, "")).join(", ")}</small></span>
                  </label>
                ))}
              </fieldset>
            )}
            {draft.categoryId === "combos" && <ComboFields draft={draft} setDraft={setDraft} products={products} />}
            </fieldset>
            {savedMsg && <div className="notice notice--ok" role="status">{savedMsg}</div>}
            {canEdit && (
              <button type="submit" className="btn btn--primary" disabled={nameMissing}>
                Salvar {draft.name || "produto"}
              </button>
            )}
          </form>
        ) : (
          <div className="panel empty">Escolha um produto para editar.</div>
        )}
      </div>
      )}
    </>
  );
}

function PizzaRulesPanel({ rules, onChange, onSave }: { rules: PizzaRules; onChange: (r: PizzaRules) => void; onSave: (r: PizzaRules) => Promise<boolean> }) {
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
        <p className="muted">Quantos sabores o cliente pode juntar numa pizza: só inteira, 2, 4 ou 8. Vale para todas as pizzas do cardápio.</p>
        <div className="seg" role="group" aria-label="Máximo de sabores por pizza">
          {[1, 2, 4, 8].map((n) => (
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
        <p className="muted">Bordas ligadas aparecem como opção em toda pizza. Sem borda cadastrada, o cardápio não mostra a opção.</p>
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
        <button type="button" className="btn btn--primary" disabled={saved || rules.crusts.some((c) => !c.name.trim())} onClick={async () => setSaved(await onSave(rules))}>
          {saved ? "Regras salvas" : "Salvar regras da pizza"}
        </button>
        {rules.crusts.some((c) => !c.name.trim()) && <span className="field-error">Dê um nome para cada borda.</span>}
      </div>
    </div>
  );
}

function ComboFields({ draft, setDraft, products }: { draft: Product; setDraft: (p: Product) => void; products: Product[] }) {
  const combo: ComboRule = draft.combo ?? { pizzas: 2, flavorOptions: [], drinks: 0, drinkOptions: [] };
  const set = (patch: Partial<ComboRule>) => setDraft({ ...draft, isPizza: false, combo: { ...combo, ...patch } });
  const pizzas = products.filter((p) => p.isPizza && !combo.flavorOptions.some((o) => o.name === p.name));
  const drinks = products.filter((p) => p.categoryId === "bebidas");
  const [adding, setAdding] = useState("");
  return (
    <div className="combo-fields">
      <div className="row-2">
        <label className="field">
          <span>Pizzas que o cliente escolhe</span>
          <select className="input" value={combo.pizzas} onChange={(e) => set({ pizzas: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 0 ? "Nenhuma (combo fechado)" : n}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Refris incluídos</span>
          <select className="input" value={combo.drinks} onChange={(e) => set({ drinks: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>

      {combo.pizzas > 0 && (
        <div className="field">
          <span>Sabores do combo e acréscimo de cada um</span>
          {combo.flavorOptions.length === 0 && <span className="field-error">Adicione pelo menos um sabor.</span>}
          <ul className="flavor-opts">
            {combo.flavorOptions.map((o) => (
              <li key={o.id}>
                <span>{o.name}</span>
                <MoneyField
                  key={`${draft.id}-${o.id}`}
                  label={`Acréscimo de ${o.name}`}
                  hideLabel
                  cents={o.extraCents}
                  onChange={(c) => set({ flavorOptions: combo.flavorOptions.map((x) => (x.id === o.id ? { ...x, extraCents: c } : x)) })}
                />
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ flavorOptions: combo.flavorOptions.filter((x) => x.id !== o.id) })} aria-label={`Tirar ${o.name} do combo`}>
                  Tirar
                </button>
              </li>
            ))}
          </ul>
          <select
            className="input"
            value={adding}
            onChange={(e) => {
              const prod = pizzas.find((p) => p.id === e.target.value);
              if (prod) set({ flavorOptions: [...combo.flavorOptions, { id: prod.id, name: prod.name, extraCents: 0 }] });
              setAdding("");
            }}
          >
            <option value="">Adicionar sabor do cardápio…</option>
            {pizzas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}

      {combo.drinks > 0 && (
        <fieldset className="rules-radio">
          <legend>Refris que o cliente pode escolher</legend>
          {drinks.map((d) => (
            <label key={d.id} className="check">
              <input
                type="checkbox"
                checked={combo.drinkOptions.includes(d.name)}
                onChange={() => set({ drinkOptions: combo.drinkOptions.includes(d.name) ? combo.drinkOptions.filter((x) => x !== d.name) : [...combo.drinkOptions, d.name] })}
              />
              <span>{d.name}</span>
            </label>
          ))}
          {combo.drinkOptions.length === 0 && <span className="field-error">Escolha pelo menos um refri.</span>}
        </fieldset>
      )}

      {combo.fixed && combo.fixed.length > 0 && (
        <div className="field">
          <span>Já vem no combo</span>
          <ul className="complement-list">{combo.fixed.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}
      <p className="muted" style={{ fontSize: "var(--t-xs)" }}>O acréscimo soma ao preço do combo quando o cliente escolhe aquele sabor.</p>
    </div>
  );
}
