"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { IconCheck, IconCopy, IconGrip, IconImage, IconPlus } from "@/components/icons";
import { linkCodes, productUrl } from "@/lib/short-link";
import { MoneyField } from "@/components/money-field";
import { money } from "@/lib/money";
import type { Category, CategoryWindow, ComboRule, ComplementGroup, Crust, PizzaRules, Product } from "@/lib/types";
import { categoryShown, WEEKDAY_SHORT, windowText } from "@/lib/hours";

export function MenuEditor(props: { categories: Category[]; products: Product[]; complements: ComplementGroup[]; pizzaRules: PizzaRules; storeSlug: string; storeSub: string; canEdit?: boolean; version: string }) {
  // Gerente: só marca disponível ou em falta. Preços, itens e regras ficam com o Administrador.
  const canEdit = props.canEdit ?? true;
  const [tab, setTab] = useState<"produtos" | "regras" | "adicionais">("produtos");
  const [rules, setRules] = useState(props.pizzaRules);
  const [cats, setCats] = useState(props.categories);
  const [products, setProducts] = useState(props.products);
  const [complements, setComplements] = useState(props.complements);
  const [catEdit, setCatEdit] = useState(false);
  const [catId, setCatId] = useState(props.categories[0].id);
  const first = props.products.find((p) => p.categoryId === props.categories[0]?.id) ?? null;
  const [prodId, setProdId] = useState<string | null>(first?.id ?? null);
  const [draft, setDraft] = useState<Product | null>(first ? { ...first } : null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // link curto de cada produto (o servidor grava o mesmo código ao salvar)
  const codes = useMemo(() => linkCodes(products), [products]);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const urlOf = (p: Product) => (origin ? productUrl(props.storeSlug, props.storeSub, codes.get(p.id)!, process.env.NEXT_PUBLIC_FORNUM_DOMAIN, origin) : "");

  /** Grava o cardápio inteiro no servidor. Gerente só tem o disponível / em falta gravado. */
  // versão do cardápio que esta tela abriu; outra tela que salvar depois faz esta parar de gravar
  const versionRef = useRef(props.version);
  const [stale, setStale] = useState(false);
  const persist = async (next: { cats?: Category[]; products?: Product[]; rules?: PizzaRules; complements?: ComplementGroup[] }) => {
    setError(null);
    const cardapio = { categories: next.cats ?? cats, products: next.products ?? products, complements: next.complements ?? complements, pizzaRules: next.rules ?? rules };
    if (stale) return false;
    try {
      const res = await fetch("/api/cardapio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: props.storeSlug, cardapio, versao: versionRef.current }) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.conflito) {
        setStale(true);
        return false;
      }
      if (!res.ok) throw new Error(body.erro ?? "Não foi possível salvar.");
      if (typeof body.versao === "string") versionRef.current = body.versao;
      return true;
    } catch (e) {
      setError(`${e instanceof Error ? e.message : "Não foi possível salvar."} A mudança ainda não chegou ao cardápio do cliente.`);
      return false;
    }
  };

  const inCat = products.filter((p) => p.categoryId === catId);
  const cat = cats.find((c) => c.id === catId) ?? cats[0];

  const pick = (p: Product) => {
    setProdId(p.id);
    setDraft({ ...p });
    setSavedMsg(null);
    setConfirmDel(false);
  };
  /** Cópia do produto (com foto, preço e adicionais), pronta para renomear e salvar. */
  const duplicate = () => {
    if (!draft) return;
    const copy: Product = { ...structuredClone(draft), id: `p-${Date.now().toString(36)}`, name: `${draft.name} (cópia)` };
    setProdId(copy.id);
    setDraft(copy);
    setConfirmDel(false);
    setSavedMsg("Cópia criada. Troque o nome e o que mais precisar, e salve.");
  };
  const removeProduct = async () => {
    if (!draft) return;
    const next = products.filter((p) => p.id !== draft.id);
    const name = draft.name;
    const existed = next.length !== products.length;
    setProducts(next);
    setDraft(null);
    setProdId(null);
    setConfirmDel(false);
    if (!existed || (await persist({ products: next }))) setSavedMsg(`${name || "Produto"} apagado do cardápio.`);
  };
  // categorias: criar, editar (nome, visível, período) e apagar
  const newCategory = () => {
    const c: Category = { id: `cat-${Date.now().toString(36)}`, name: "Nova categoria", short: "Nova", position: cats.length + 1, visible: true, window: null };
    const next = [...cats, c];
    setCats(next);
    setCatId(c.id);
    setCatEdit(true);
    setDraft(null);
    setProdId(null);
    void persist({ cats: next });
  };
  const saveCategory = async (c: Category) => {
    const next = cats.map((x) => (x.id === c.id ? c : x));
    setCats(next);
    if (await persist({ cats: next })) {
      setCatEdit(false);
      setSavedMsg(`Categoria ${c.name} salva.`);
    }
  };
  const deleteCategory = async (id: string, moveTo: string | null) => {
    const left = cats.filter((c) => c.id !== id).map((c, i) => ({ ...c, position: i + 1 }));
    const nextProducts = moveTo ? products.map((p) => (p.categoryId === id ? { ...p, categoryId: moveTo } : p)) : products.filter((p) => p.categoryId !== id);
    const gone = cats.find((c) => c.id === id)?.name ?? "Categoria";
    setCats(left);
    setProducts(nextProducts);
    setCatId(moveTo ?? left[0]?.id ?? "");
    setCatEdit(false);
    setDraft(null);
    setProdId(null);
    if (await persist({ cats: left, products: nextProducts })) setSavedMsg(`${gone} apagada.${moveTo ? " Os produtos foram para a outra categoria." : ""}`);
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
    if (await persist({ products: next })) {
      setCatId(draft.categoryId);
      setSavedMsg(`${draft.name} salvo. Já aparece assim no cardápio do cliente.`);
    }
  };
  // foto: reduz no navegador (a Vercel aceita até 4,5 MB por envio), envia e já grava no produto salvo
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const setPhoto = async (file: File | null) => {
    if (!draft) return;
    setPhotoErr(null);
    let url: string | null = null;
    if (file) {
      setPhotoBusy(true);
      try {
        const body = new FormData();
        body.set("loja", props.storeSlug);
        body.set("foto", await shrink(file));
        const res = await fetch("/api/cardapio", { method: "POST", body });
        const b = (await res.json().catch(() => ({}))) as { url?: string; erro?: string };
        if (!res.ok || !b.url) throw new Error(b.erro ?? "Não deu para enviar a foto.");
        url = b.url;
      } catch (e) {
        setPhotoBusy(false);
        return setPhotoErr(e instanceof Error ? e.message : "Não deu para enviar a foto.");
      }
      setPhotoBusy(false);
    }
    setDraft({ ...draft, imageUrl: url });
    if (products.some((p) => p.id === draft.id)) {
      const next = products.map((p) => (p.id === draft.id ? { ...p, imageUrl: url } : p));
      setProducts(next);
      if (await persist({ products: next })) setSavedMsg(url ? `Foto de ${draft.name} salva. Já aparece no cardápio.` : `Foto de ${draft.name} removida.`);
    } else setSavedMsg("Foto pronta. Salve o produto para ela entrar no cardápio.");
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
            {canEdit && <button type="button" className="btn btn--ghost" aria-pressed={tab === "adicionais"} onClick={() => setTab("adicionais")}>Adicionais</button>}
          </div>
          {canEdit && <Link className="btn" href={`/c/${props.storeSlug}`}>Ver como o cliente vê</Link>}
          {tab === "produtos" && canEdit && <button type="button" className="btn btn--primary" onClick={newProduct}><IconPlus />Novo produto</button>}
        </div>
      </div>

      {stale && (
        <div className="notice notice--alert" role="alert">
          <span>
            <strong>O cardápio foi alterado em outra tela depois que você abriu esta.</strong> Para não apagar essas mudanças, esta tela parou de salvar. Recarregue para ver a versão atual e refaça a última mudança.
          </span>
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Recarregar</button>
        </div>
      )}
      {error && <div className="notice notice--alert" role="alert">{error}</div>}
      {savedMsg && !draft && tab === "produtos" && <div className="notice notice--ok" role="status">{savedMsg}</div>}
      {tab === "regras" ? (
        <PizzaRulesPanel rules={rules} onChange={setRules} onSave={(r) => persist({ rules: r })} />
      ) : tab === "adicionais" ? (
        <ComplementsPanel
          groups={complements}
          products={products}
          onSave={async (g) => {
            // grupo apagado sai também dos produtos que usavam
            const ids = new Set(g.map((x) => x.id));
            const nextProducts = products.map((p) => ({ ...p, complementGroupIds: p.complementGroupIds.filter((x) => ids.has(x)) }));
            const ok = await persist({ complements: g, products: nextProducts });
            if (ok) {
              setComplements(g);
              setProducts(nextProducts);
              if (draft) setDraft({ ...draft, complementGroupIds: draft.complementGroupIds.filter((x) => ids.has(x)) });
            }
            return ok;
          }}
        />
      ) : !cat ? (
        <div className="panel empty">
          Nenhuma categoria ainda. {canEdit && <button type="button" className="btn btn--primary" onClick={newCategory}><IconPlus size={14} />Criar categoria</button>}
        </div>
      ) : (
      <div className="editor">
        <nav className="panel cats" aria-label="Categorias">
          <div className="cats-head">
            <h2>Categorias</h2>
            {canEdit && <button type="button" className="btn btn--ghost btn--sm" onClick={newCategory}><IconPlus size={14} />Nova</button>}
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
              onClick={() => { setCatId(c.id); setCatEdit(false); }}
            >
              <IconGrip size={14} />
              <span className="cat-name">{c.name}</span>
              {c.visible === false ? <span className="tag tag--muted">Oculta</span> : c.window ? <span className="tag tag--muted" title={windowText(c.window)}>Período</span> : null}
              <span className="n num">{products.filter((p) => p.categoryId === c.id).length}</span>
            </button>
          ))}
          <p className="muted" style={{ fontSize: "var(--t-xs)", padding: "8px 10px 4px" }}>Arraste para mudar a ordem no cardápio.</p>
        </nav>

        <section aria-labelledby="cat-title" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="cat-head">
            <div>
              <h2 id="cat-title" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>{cat.name}</h2>
              <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
                {inCat.length} produtos. {cat.visible === false ? "Oculta no cardápio." : cat.window ? `Aparece ${windowText(cat.window)}${categoryShown(cat) ? " (aparecendo agora)" : " (fora do período agora)"}.` : "Aparece o tempo todo."}
              </p>
            </div>
            {canEdit && !catEdit && <button type="button" className="btn btn--sm" onClick={() => setCatEdit(true)}>Editar categoria</button>}
          </div>
          {canEdit && catEdit && (
            <CategoryPanel
              key={cat.id}
              cat={cat}
              others={cats.filter((c) => c.id !== cat.id)}
              count={inCat.length}
              onCancel={() => setCatEdit(false)}
              onSave={(c) => void saveCategory(c)}
              onDelete={(moveTo) => void deleteCategory(cat.id, moveTo)}
            />
          )}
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
                        <CopyLink url={urlOf(p)} name={p.name} />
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
            {codes.get(draft.id) && <PdvCode code={codes.get(draft.id)!} />}
            {!canEdit && (
              <>
                <p className="notice"><span>Você pode deixar este item <strong>em falta</strong> ou <strong>disponível</strong>. O resto só o Administrador muda.</span></p>
                <button type="button" className={`btn ${draft.available ? "btn--ghost" : "btn--primary"}`} onClick={() => toggle(draft.id)}>
                  {draft.available ? "Marcar em falta" : "Marcar disponível"}
                </button>
              </>
            )}
            <fieldset className="plain-fieldset" disabled={!canEdit}>
            <div className="photo-field">
              <label className={`photo${draft.imageUrl ? " photo--has" : ""}`} aria-busy={photoBusy || undefined}>
                {draft.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.imageUrl} alt={`Foto de ${draft.name || "produto"}`} />
                ) : (
                  <>
                    <IconImage size={18} />
                    {photoBusy ? "Enviando a foto…" : "Foto do produto: clique para escolher"}
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  className="sr-only"
                  disabled={photoBusy}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (f) void setPhoto(f);
                  }}
                />
              </label>
              {draft.imageUrl && (
                <div className="photo-actions">
                  <span className="muted">{photoBusy ? "Enviando…" : "Clique na foto para trocar."}</span>
                  <button type="button" className="btn btn--ghost" disabled={photoBusy} onClick={() => void setPhoto(null)}>Remover foto</button>
                </div>
              )}
              {photoErr && <p className="field-error" role="alert">{photoErr}</p>}
            </div>
            <label className="field">
              <span>Categoria</span>
              <select className="input" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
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
                {complements.length === 0 && <p className="muted">Nenhum grupo de adicionais. Crie na aba Adicionais.</p>}
                {complements.map((g) => (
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
              <div className="prod-actions">
                <button type="submit" className="btn btn--primary" disabled={nameMissing}>
                  Salvar {draft.name || "produto"}
                </button>
                <button type="button" className="btn" onClick={duplicate} disabled={nameMissing}>Duplicar</button>
                {confirmDel ? (
                  <>
                    <button type="button" className="btn btn--danger" onClick={() => void removeProduct()}>Confirmar: apagar</button>
                    <button type="button" className="btn btn--ghost" onClick={() => setConfirmDel(false)}>Não apagar</button>
                  </>
                ) : (
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirmDel(true)}>Apagar</button>
                )}
              </div>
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

/** Reduz a foto no navegador para no máximo 1600 px (JPEG). Se o navegador não abrir o formato (HEIC no Chrome), envia o original. */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return file;
    return new File([blob], "foto.jpg", { type: "image/jpeg" });
  } catch {
    if (file.size > 4 * 1024 * 1024) throw new Error("Este navegador não abre esse formato e o arquivo passa de 4 MB. Envie em JPG ou PNG.");
    return file;
  }
}

/** Nome, nome curto (aba do cardápio), visível ou oculta e período em que aparece. */
function CategoryPanel({ cat, others, count, onCancel, onSave, onDelete }: { cat: Category; others: Category[]; count: number; onCancel: () => void; onSave: (c: Category) => void; onDelete: (moveTo: string | null) => void }) {
  const [c, setC] = useState<Category>({ visible: true, window: null, ...cat });
  const [del, setDel] = useState(false);
  const [moveTo, setMoveTo] = useState<string>(others[0]?.id ?? "");
  const w: CategoryWindow = c.window ?? { days: [1, 2, 3, 4, 5], from: "11:00", to: "14:30" };
  const setW = (patch: Partial<CategoryWindow>) => setC({ ...c, window: { ...w, ...patch } });
  const badWindow = !!c.window && (c.window.days.length === 0 || c.window.from === c.window.to);
  return (
    <section className="panel cat-panel" aria-label={`Editar a categoria ${cat.name}`}>
      <div className="row-2">
        <label className="field">
          <span>Nome da categoria</span>
          <input className="input" value={c.name} maxLength={60} aria-invalid={!c.name.trim() || undefined} onChange={(e) => setC({ ...c, name: e.target.value })} />
        </label>
        <label className="field">
          <span>Nome curto (aba do cardápio)</span>
          <input className="input" value={c.short} maxLength={30} onChange={(e) => setC({ ...c, short: e.target.value })} />
        </label>
      </div>
      <button type="button" role="switch" aria-checked={c.visible !== false} className="switch" onClick={() => setC({ ...c, visible: c.visible === false })}>
        <span className="switch-track"><span className="switch-knob" /></span>
        {c.visible === false ? "Oculta no cardápio" : "Visível no cardápio"}
      </button>
      {c.visible !== false && (
        <>
          <button type="button" role="switch" aria-checked={!!c.window} className="switch" onClick={() => setC({ ...c, window: c.window ? null : w })}>
            <span className="switch-track"><span className="switch-knob" /></span>
            Visível só em alguns dias e horários
          </button>
          {c.window && (
            <div className="cat-window">
              <div className="chips" role="group" aria-label="Dias em que aparece">
                {WEEKDAY_SHORT.map((d, i) => (
                  <button key={d} type="button" className="btn btn--ghost" aria-pressed={w.days.includes(i)} onClick={() => setW({ days: w.days.includes(i) ? w.days.filter((x) => x !== i) : [...w.days, i].sort() })}>{d}</button>
                ))}
              </div>
              <div className="row-2">
                <label className="field"><span>Das</span><input className="input" type="time" value={w.from} onChange={(e) => setW({ from: e.target.value })} /></label>
                <label className="field"><span>Até</span><input className="input" type="time" value={w.to} onChange={(e) => setW({ to: e.target.value })} /></label>
              </div>
              {badWindow ? <span className="field-error">Escolha pelo menos um dia e horários diferentes de início e fim.</span> : <span className="muted">Aparece {windowText(w)}. Fora disso, some do cardápio e não dá para pedir.</span>}
            </div>
          )}
        </>
      )}
      <div className="prod-actions">
        <button type="button" className="btn btn--primary" disabled={!c.name.trim() || badWindow} onClick={() => onSave({ ...c, name: c.name.trim(), short: c.short.trim() || c.name.trim().slice(0, 30) })}>Salvar categoria</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
        {!del && <button type="button" className="btn btn--ghost" onClick={() => setDel(true)}>Apagar categoria</button>}
      </div>
      {del && (
        <div className="notice notice--alert cat-del" role="group" aria-label="Apagar categoria">
          {count === 0 ? (
            <span>A categoria está vazia.</span>
          ) : others.length ? (
            <label className="field">
              <span>Ela tem {count} {count === 1 ? "produto" : "produtos"}. Mover para</span>
              <select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                <option value="">Apagar os produtos junto</option>
              </select>
            </label>
          ) : (
            <span>É a única categoria: os {count} produtos serão apagados junto.</span>
          )}
          <div className="prod-actions">
            <button type="button" className="btn btn--danger" onClick={() => onDelete(count && moveTo ? moveTo : null)}>Confirmar: apagar categoria</button>
            <button type="button" className="btn btn--ghost" onClick={() => setDel(false)}>Não apagar</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Grupos de adicionais (refri, molho, topping…): criar, editar opções e preços, apagar. */
function ComplementsPanel({ groups, products, onSave }: { groups: ComplementGroup[]; products: Product[]; onSave: (g: ComplementGroup[]) => Promise<boolean> }) {
  const [list, setList] = useState(groups);
  const [saved, setSaved] = useState(true);
  const [confirm, setConfirm] = useState<string | null>(null);
  const set = (next: ComplementGroup[]) => { setList(next); setSaved(false); };
  const setGroup = (id: string, patch: Partial<ComplementGroup>) => set(list.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const problem = list.find((g) => !g.name.trim()) ? "Dê um nome para cada grupo." : list.find((g) => g.options.some((o) => !o.name.trim())) ? "Dê um nome para cada opção." : list.find((g) => g.options.length === 0) ? "Cada grupo precisa de pelo menos uma opção." : null;
  return (
    <div className="rules">
      <section className="panel rules-block" aria-labelledby="adic">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h2 id="adic">Grupos de adicionais</h2>
          <button type="button" className="btn btn--sm" onClick={() => set([...list, { id: uid("grupo"), name: "", max: 1, options: [{ id: uid("op"), name: "", priceCents: 0 }] }])}>
            <IconPlus size={14} />Novo grupo
          </button>
        </div>
        <p className="muted">Cada grupo aparece nos produtos que você marcar (na aba Produtos). O cliente escolhe até o máximo de opções do grupo.</p>
        {list.length === 0 && <p className="empty">Nenhum grupo de adicionais.</p>}
        {list.map((g) => {
          const used = products.filter((p) => p.complementGroupIds.includes(g.id)).length;
          return (
            <div key={g.id} className="group-card">
              <div className="row-2">
                <label className="field">
                  <span>Nome do grupo</span>
                  <input className="input" value={g.name} placeholder="Ex.: Molhos" aria-invalid={!g.name.trim() || undefined} onChange={(e) => setGroup(g.id, { name: e.target.value })} />
                </label>
                <label className="field">
                  <span>O cliente escolhe até</span>
                  <select className="input" value={g.max} onChange={(e) => setGroup(g.id, { max: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} {n === 1 ? "opção" : "opções"}</option>)}
                  </select>
                </label>
              </div>
              <ul className="opt-list">
                {g.options.map((o) => (
                  <li key={o.id}>
                    <label className="sr-only" htmlFor={`o-${o.id}`}>Nome da opção</label>
                    <input id={`o-${o.id}`} className="input" value={o.name} placeholder="Ex.: Maionese verde" aria-invalid={!o.name.trim() || undefined} onChange={(e) => setGroup(g.id, { options: g.options.map((x) => (x.id === o.id ? { ...x, name: e.target.value } : x)) })} />
                    <MoneyField key={o.id} label={`Preço de ${o.name || "opção"}`} hideLabel cents={o.priceCents} onChange={(c) => setGroup(g.id, { options: g.options.map((x) => (x.id === o.id ? { ...x, priceCents: c } : x)) })} />
                    <button type="button" className="btn btn--sm btn--ghost" aria-label={`Remover ${o.name || "opção"}`} onClick={() => setGroup(g.id, { options: g.options.filter((x) => x.id !== o.id) })}>Remover</button>
                  </li>
                ))}
              </ul>
              <div className="prod-actions">
                <button type="button" className="btn btn--sm" onClick={() => setGroup(g.id, { options: [...g.options, { id: uid("op"), name: "", priceCents: 0 }] })}><IconPlus size={14} />Nova opção</button>
                {confirm === g.id ? (
                  <>
                    <button type="button" className="btn btn--sm btn--danger" onClick={() => { set(list.filter((x) => x.id !== g.id)); setConfirm(null); }}>Confirmar: apagar grupo</button>
                    <button type="button" className="btn btn--sm btn--ghost" onClick={() => setConfirm(null)}>Não apagar</button>
                  </>
                ) : (
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => setConfirm(g.id)}>Apagar grupo</button>
                )}
                <span className="muted">{used ? `Em ${used} ${used === 1 ? "produto" : "produtos"}.` : "Em nenhum produto ainda."}</span>
              </div>
            </div>
          );
        })}
      </section>
      <div className="rules-save">
        <button type="button" className="btn btn--primary" disabled={saved || !!problem} onClick={async () => setSaved(await onSave(list))}>
          {saved ? "Adicionais salvos" : "Salvar adicionais"}
        </button>
        {problem && <span className="field-error">{problem}</span>}
      </div>
    </div>
  );
}

/** Código para o lojista colar no iFood e na 99Food: é por ele que o item do pedido casa com o produto. */
function PdvCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      /* sem permissão: o código segue visível */
    }
  };
  return (
    <p className="pdv-code">
      <span>Código PDV (iFood e 99Food): <strong>{code}</strong></span>
      <button type="button" className="btn btn--sm" onClick={copy}>
        {done ? <IconCheck size={14} /> : <IconCopy size={14} />}
        {done ? "Copiado" : "Copiar"}
      </button>
    </p>
  );
}

/** Link curto do produto, embaixo do nome: um clique no ícone copia. */
function CopyLink({ url, name }: { url: string; name: string }) {
  const [done, setDone] = useState(false);
  if (!url) return null;
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      /* sem permissão: o link segue visível para copiar à mão */
    }
  };
  return (
    <span className="prod-link">
      <span className="prod-link-url">{url.replace(/^https?:\/\//, "")}</span>
      <button type="button" className="prod-link-copy" onClick={copy} aria-label={`Copiar o link de ${name}`} title="Copiar link">
        {done ? <IconCheck size={14} /> : <IconCopy size={14} />}
      </button>
      {done && <span className="prod-link-ok" role="status">Copiado</span>}
    </span>
  );
}
