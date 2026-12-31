"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { IconPlus, IconSearch, IconX } from "@/components/icons";
import { quote } from "@/lib/delivery";
import { priceLine, type MenuDoc, type MenuPick } from "@/lib/menu-price";
import { money, parseCents } from "@/lib/money";
import { activeCrusts } from "@/lib/pizza";
import { hhmm, whenLabel } from "@/lib/hours";
import type { StoreClock } from "@/lib/data/schedule";
import type { DeliverySettings, DiningSettings, DistanceBand, Product } from "@/lib/types";

/**
 * Pedido por telefone ou balcão. Vai para o banco como os do cardápio: chega no
 * kanban, na cozinha, no link do motoboy e no caixa. O servidor confere preço,
 * distância (Google Maps) e total; a tela só mostra a prévia.
 */

interface Line {
  key: string;
  name: string;
  detail?: string;
  qty: number;
  unitCents: number;
  pick: MenuPick;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const phoneMask = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

export function NewOrderDialog({ storeSlug, menu, bands, settings, dining, onClose, onCreated }: {
  storeSlug: string;
  menu: MenuDoc;
  bands: DistanceBand[];
  settings: DeliverySettings;
  dining: DiningSettings;
  onClose: () => void;
  onCreated: (code: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  const [canal, setCanal] = useState<"telefone" | "balcao">("telefone");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  const [chosen, setType] = useState<"delivery" | "retirada">("delivery");
  // forma desligada em Configurações não é oferecida
  const type = !dining.delivery ? "retirada" : !dining.pickup ? "delivery" : chosen;
  const [address, setAddress] = useState("");
  const [dist, setDist] = useState<{ km: number; found: string } | null>(null);
  const [distErr, setDistErr] = useState<string | null>(null);
  const [distBusy, setDistBusy] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<"dinheiro" | "maquininha" | null>(null);
  const [change, setChange] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // loja fechada: o pedido entra na fila da abertura ou num horário agendado
  const [clock, setClock] = useState<StoreClock | null>(null);
  const [when, setWhen] = useState<"abertura" | number | null>(null);
  useEffect(() => {
    fetch(`/api/pedidos/horarios?loja=${encodeURIComponent(storeSlug)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: StoreClock | null) => c && setClock(c))
      .catch(() => undefined);
  }, [storeSlug]);
  const closed = !!clock && !clock.open;

  // cliente conhecido: nome e últimos endereços
  const digits = phone.replace(/\D/g, "");
  useEffect(() => {
    if (digits.length < 10) return setKnown([]);
    let stop = false;
    fetch(`/api/pedidos/cliente?loja=${encodeURIComponent(storeSlug)}&tel=${digits}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { cliente: { name: string; addresses: string[] } | null } | null) => {
        if (stop || !b?.cliente) return;
        setName((n) => n || b.cliente!.name);
        setKnown(b.cliente.addresses);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [digits, storeSlug]);

  const calc = async (text = address) => {
    if (text.trim().length < 5) return setDistErr("Informe rua, número e bairro.");
    setDistBusy(true);
    setDistErr(null);
    try {
      const r = await fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, endereco: text }) });
      const b = (await r.json().catch(() => ({}))) as { km?: number; endereco?: string; erro?: string };
      if (!r.ok || typeof b.km !== "number") throw new Error(b.erro ?? "Não foi possível calcular.");
      setDist({ km: b.km, found: b.endereco ?? text });
    } catch (e) {
      setDist(null);
      setDistErr(e instanceof Error ? e.message : "Não foi possível calcular.");
    } finally {
      setDistBusy(false);
    }
  };

  const subtotal = lines.reduce((t, l) => t + l.qty * l.unitCents, 0);
  const q = type === "delivery" && dist ? quote(bands, settings, dist.km, subtotal) : null;
  const fee = q && q.ok ? q.feeCents : 0;
  const total = subtotal + fee;
  const changeCents = change.trim() ? parseCents(change) : null;

  const problems = [
    name.trim().length < 2 && "o nome",
    (canal === "telefone" || type === "delivery" || digits) && (digits.length < 10 || digits.length > 11) && "o telefone com DDD",
    type === "delivery" && !dist && "o endereço calculado",
    type === "delivery" && q && !q.ok && "um endereço dentro da área",
    lines.length === 0 && "os itens",
    type === "delivery" && subtotal > 0 && subtotal < settings.minOrderCents && `o mínimo de ${money(settings.minOrderCents)}`,
    !method && "a forma de pagamento",
    closed && clock?.next && when === null && "quando o pedido entra (abertura ou horário)",
    closed && !clock?.next && "um horário de funcionamento (a loja está sem horário de abertura)",
    method === "dinheiro" && changeCents !== null && changeCents < total && "um troco maior que o total",
  ].filter(Boolean) as string[];

  const submit = async () => {
    if (problems.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/pedidos/balcao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loja: storeSlug,
          canal,
          metodo: method,
          cliente: { nome: name, telefone: digits },
          pedido: {
            type,
            address: type === "delivery" ? address.trim() : null,
            distanceKm: type === "delivery" ? dist?.km ?? null : null,
            etaMin: q && q.ok ? q.band.etaMin : 30,
            when: closed ? when ?? "agora" : "agora",
            changeForCents: method === "dinheiro" ? changeCents : null,
            lines: lines.map((l) => ({ name: l.name, detail: l.detail, qty: l.qty, unitCents: l.unitCents, pick: l.pick })),
          },
        }),
      });
      const b = (await r.json().catch(() => ({}))) as { code?: string; erro?: string };
      if (!r.ok || !b.code) throw new Error(b.erro ?? "Não foi possível lançar o pedido.");
      onCreated(b.code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível lançar o pedido.");
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="modal modal--wide new-order" onClose={onClose} aria-labelledby="no-title">
      <div className="modal-head">
        <h2 id="no-title">Novo pedido</h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Fechar"><IconX size={16} /></button>
      </div>
      <div className="modal-body no-body">
        <div className="no-col">
          <div className="seg" role="group" aria-label="Canal">
            <button type="button" className={`btn${canal === "telefone" ? " is-on" : ""}`} aria-pressed={canal === "telefone"} onClick={() => setCanal("telefone")}>Telefone</button>
            <button type="button" className={`btn${canal === "balcao" ? " is-on" : ""}`} aria-pressed={canal === "balcao"} onClick={() => { setCanal("balcao"); setType("retirada"); }}>Balcão</button>
          </div>
          <div className="no-row">
            <label className="field">
              <span>Telefone{canal === "balcao" && type === "retirada" ? " (opcional)" : ""}</span>
              <input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(phoneMask(e.target.value))} placeholder="(51) 99999-9999" autoFocus />
            </label>
            <label className="field">
              <span>Nome do cliente</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </div>

          <div className="seg" role="group" aria-label="Como recebe">
            {dining.delivery && <button type="button" className={`btn${type === "delivery" ? " is-on" : ""}`} aria-pressed={type === "delivery"} onClick={() => setType("delivery")}>Entrega</button>}
            {dining.pickup && <button type="button" className={`btn${type === "retirada" ? " is-on" : ""}`} aria-pressed={type === "retirada"} onClick={() => setType("retirada")}>Retira na loja</button>}
          </div>
          {type === "delivery" && (
            <div className="no-address">
              {known.length > 0 && (
                <div className="no-chips" role="group" aria-label="Endereços usados antes">
                  {known.map((a) => (
                    <button key={a} type="button" className="btn btn--sm" onClick={() => { setAddress(a); void calc(a); }}>{a}</button>
                  ))}
                </div>
              )}
              <form className="no-row no-row--end" onSubmit={(e) => { e.preventDefault(); void calc(); }}>
                <label className="field">
                  <span>Endereço (rua, número e bairro)</span>
                  <input className="input" value={address} onChange={(e) => { setAddress(e.target.value); setDist(null); }} />
                </label>
                <button className="btn" disabled={distBusy}>{distBusy ? "Calculando…" : "Calcular taxa"}</button>
              </form>
              {distErr && <p className="notice notice--alert" role="alert">{distErr}</p>}
              {dist && q && (
                <p className={`notice${q.ok ? "" : " notice--alert"}`}>
                  {dist.found}: {dist.km.toLocaleString("pt-BR")} km. {q.ok ? `Entrega ${fee ? money(fee) : "grátis"}, ${q.band.etaMin} min.` : "Fora da área de entrega."}
                </p>
              )}
            </div>
          )}

          <ItemPicker menu={menu} onAdd={(l) => setLines((ls) => {
            const same = ls.find((x) => x.key === l.key);
            return same ? ls.map((x) => (x === same ? { ...x, qty: x.qty + l.qty } : x)) : [...ls, l];
          })} />
        </div>

        <div className="no-col no-summary">
          <h3>Itens</h3>
          {lines.length === 0 ? (
            <p className="muted">Nenhum item ainda.</p>
          ) : (
            <ul className="no-lines">
              {lines.map((l) => (
                <li key={l.key}>
                  <span>
                    <strong>{l.name}</strong>
                    {l.detail && <small>{l.detail}</small>}
                  </span>
                  <span className="stepper">
                    <button type="button" aria-label={`Menos ${l.name}`} onClick={() => setLines(lines.flatMap((x) => (x !== l ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])))}>−</button>
                    <b className="num">{l.qty}</b>
                    <button type="button" aria-label={`Mais ${l.name}`} onClick={() => setLines(lines.map((x) => (x === l ? { ...x, qty: x.qty + 1 } : x)))}>+</button>
                  </span>
                  <span className="num">{money(l.qty * l.unitCents)}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="no-totals">
            <dt>Subtotal</dt><dd className="num">{money(subtotal)}</dd>
            {type === "delivery" && (<><dt>Entrega</dt><dd className="num">{dist ? (fee ? money(fee) : "grátis") : "calcule o endereço"}</dd></>)}
            <dt><strong>Total</strong></dt><dd className="num"><strong>{money(total)}</strong></dd>
          </dl>
          <fieldset className="plain-fieldset no-pay">
            <legend>Pagamento na {type === "delivery" ? "entrega" : "retirada"}</legend>
            <div className="seg" role="group" aria-label="Forma de pagamento">
              <button type="button" className={`btn${method === "dinheiro" ? " is-on" : ""}`} aria-pressed={method === "dinheiro"} onClick={() => setMethod("dinheiro")}>Dinheiro</button>
              <button type="button" className={`btn${method === "maquininha" ? " is-on" : ""}`} aria-pressed={method === "maquininha"} onClick={() => setMethod("maquininha")}>Maquininha</button>
            </div>
            {method === "dinheiro" && (
              <label className="field">
                <span>Troco para (opcional)</span>
                <input className="input" inputMode="decimal" value={change} onChange={(e) => setChange(e.target.value)} placeholder="0,00" />
              </label>
            )}
          </fieldset>
          {closed && clock?.next && (
            <fieldset className="plain-fieldset no-when">
              <legend>A loja está fechada. Quando o pedido entra?</legend>
              <label className="no-opt">
                <input type="radio" name="no-when" checked={when === "abertura"} onChange={() => setWhen("abertura")} />
                Na abertura, {whenLabel(clock.next.start)}
              </label>
              <label className="field">
                <span>Ou num horário agendado</span>
                <select className="input" value={typeof when === "number" ? String(when) : ""} onChange={(e) => setWhen(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Escolha o horário</option>
                  {clock.slots.slice(1).map((sl) => (
                    <option key={sl.at} value={sl.at}>{hhmm(sl.at)}{sl.left <= 0 ? " (acima do limite do intervalo)" : ` (${sl.left} ${sl.left === 1 ? "vaga" : "vagas"})`}</option>
                  ))}
                </select>
              </label>
            </fieldset>
          )}
          {error && <p className="notice notice--alert" role="alert">{error}</p>}
          {problems.length > 0 && <p className="muted no-missing">Falta: {problems.join(", ")}.</p>}
          <button type="button" className="btn btn--primary btn--block" disabled={problems.length > 0 || busy} onClick={submit}>
            {busy ? "Lançando…" : `Lançar pedido ${money(total)}`}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Lista do cardápio com busca; ao escolher, monta o item (sabores, borda, adicionais, combo). */
function ItemPicker({ menu, onAdd }: { menu: MenuDoc; onAdd: (l: Line) => void }) {
  const available = menu.products.filter((p) => p.available);
  const cats = [...menu.categories].sort((a, b) => a.position - b.position).filter((c) => available.some((p) => p.categoryId === c.id));
  const [cat, setCat] = useState(cats[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Product | null>(null);
  const term = fold(q.trim());
  const shown = term ? available.filter((p) => fold(`${p.name} ${p.description}`).includes(term)) : available.filter((p) => p.categoryId === cat);

  return (
    <section className="no-picker" aria-label="Itens do cardápio">
      <div className="picker-search">
        <IconSearch size={16} />
        <input className="input" type="search" placeholder="Buscar pelo nome do produto" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!term && (
        <div className="picker-cats" role="group" aria-label="Categorias">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setOpen(null); }}>{c.short}</button>
          ))}
        </div>
      )}
      <ul className="no-products">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" className="no-product" aria-expanded={open?.id === p.id} onClick={() => setOpen(open?.id === p.id ? null : p)}>
              <span>{p.name}</span>
              <span className="num">{money(p.promoPriceCents ?? p.priceCents)}</span>
            </button>
            {open?.id === p.id && <Builder key={p.id} menu={menu} product={p} onAdd={(l) => { onAdd(l); setOpen(null); }} />}
          </li>
        ))}
        {shown.length === 0 && <li className="muted">Nada encontrado.</li>}
      </ul>
    </section>
  );
}

function Builder({ menu, product, onAdd }: { menu: MenuDoc; product: Product; onAdd: (l: Line) => void }) {
  const pool = useMemo(() => menu.products.filter((p) => p.isPizza && !p.combo && p.available && p.categoryId !== "doces" && p.id !== product.id), [menu, product]);
  const crusts = activeCrusts(menu.pizzaRules);
  const groups = menu.complements.filter((g) => product.complementGroupIds.includes(g.id));
  const [flavors, setFlavors] = useState<string[]>([]);
  const [crust, setCrust] = useState("");
  const [opts, setOpts] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);
  const combo = product.combo;
  const [cp, setCp] = useState<string[]>(() => Array(combo?.pizzas ?? 0).fill(""));
  const [cd, setCd] = useState<string[]>(() => Array(combo?.drinks ?? 0).fill(""));

  const pick: MenuPick = combo
    ? { kind: "combo", productId: product.id, pizzas: cp, drinks: cd, options: opts }
    : { kind: "item", productId: product.id, flavors: product.isPizza ? [product.id, ...flavors.filter(Boolean)] : undefined, crust: crust || null, options: opts, note };
  const line = priceLine(menu, pick);
  const toggle = (g: (typeof groups)[number], id: string) => {
    const inGroup = opts.filter((o) => g.options.some((x) => x.id === o));
    if (opts.includes(id)) return setOpts(opts.filter((o) => o !== id));
    if (inGroup.length >= g.max) return setOpts([...opts.filter((o) => o !== inGroup[0]), id]);
    setOpts([...opts, id]);
  };

  return (
    <div className="no-builder">
      {product.isPizza && !combo && menu.pizzaRules.maxFlavors > 1 && (
        <div className="no-row">
          {Array.from({ length: menu.pizzaRules.maxFlavors - 1 }, (_, i) => (
            <label key={i} className="field">
              <span>{i + 2}º sabor (opcional)</span>
              <select className="input" value={flavors[i] ?? ""} onChange={(e) => { const f = [...flavors]; f[i] = e.target.value; setFlavors(f.slice(0, i + 1).concat(e.target.value ? f.slice(i + 1) : [])); }} disabled={i > 0 && !flavors[i - 1]}>
                <option value="">Inteira</option>
                {pool.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {product.isPizza && !combo && crusts.length > 0 && (
        <label className="field">
          <span>Borda</span>
          <select className="input" value={crust} onChange={(e) => setCrust(e.target.value)}>
            <option value="">Sem borda</option>
            {crusts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.priceCents ? ` (+${money(c.priceCents)})` : ""}</option>)}
          </select>
        </label>
      )}
      {combo && (
        <div className="no-row">
          {cp.map((v, i) => (
            <label key={`p${i}`} className="field">
              <span>Pizza {i + 1}</span>
              <select className="input" value={v} onChange={(e) => setCp(cp.map((x, k) => (k === i ? e.target.value : x)))}>
                <option value="">Escolha</option>
                {combo.flavorOptions.map((o) => <option key={o.id} value={o.id}>{o.name}{o.extraCents ? ` (+${money(o.extraCents)})` : ""}</option>)}
              </select>
            </label>
          ))}
          {cd.map((v, i) => (
            <label key={`d${i}`} className="field">
              <span>Refri {i + 1}</span>
              <select className="input" value={v} onChange={(e) => setCd(cd.map((x, k) => (k === i ? e.target.value : x)))}>
                <option value="">Escolha</option>
                {combo.drinkOptions.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <fieldset key={g.id} className="plain-fieldset no-opts">
          <legend>{g.name}{g.max > 1 ? ` (até ${g.max})` : ""}</legend>
          {g.options.map((o) => (
            <label key={o.id} className="no-opt">
              <input type="checkbox" checked={opts.includes(o.id)} onChange={() => toggle(g, o.id)} />
              {o.name}{o.priceCents ? ` (+${money(o.priceCents)})` : ""}
            </label>
          ))}
        </fieldset>
      ))}
      {!combo && (
        <label className="field">
          <span>Observação</span>
          <input className="input" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: sem cebola" />
        </label>
      )}
      <div className="no-row no-row--end">
        <span className="stepper">
          <button type="button" aria-label="Menos" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <b className="num">{qty}</b>
          <button type="button" aria-label="Mais" onClick={() => setQty(qty + 1)}>+</button>
        </span>
        <button
          type="button"
          className="btn btn--primary"
          disabled={typeof line === "string"}
          onClick={() => typeof line !== "string" && onAdd({ key: JSON.stringify(pick), ...line, qty, pick })}
        >
          <IconPlus size={14} />
          {typeof line === "string" ? (combo ? "Escolha os itens do combo" : line) : `Adicionar ${money(qty * line.unitCents)}`}
        </button>
      </div>
    </div>
  );
}
