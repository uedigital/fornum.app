"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconWhatsApp, IconX } from "@/components/icons";
import { Kbd } from "@/components/kbd";
import { WhatsButton } from "@/components/whats-button";
import { ADDRESS_MAX, composeAddress, geoText, type AddressFields } from "@/lib/address";
import { quote } from "@/lib/delivery";
import type { MenuDoc } from "@/lib/menu-price";
import { money, parseCents } from "@/lib/money";
import { hhmm, whenLabel } from "@/lib/hours";
import type { StoreClock } from "@/lib/data/schedule";
import type { DeliverySettings, DiningSettings, DistanceBand } from "@/lib/types";
import { ItemPicker, ItemPopup, type Line } from "./item-picker";

/**
 * Pedido por telefone ou balcão. Vai para o banco como os do cardápio: chega no
 * kanban, na cozinha, no link do motoboy e no caixa. O servidor confere preço,
 * distância (Google Maps) e total; a tela só mostra a prévia.
 */

const phoneMask = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};
const cepMask = (v: string) => v.replace(/\D/g, "").slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

type Dist = { for: string; km?: number; found?: string; erro?: string };

export function NewOrderDialog({ storeSlug, city, menu, bands, settings, dining, hidden, onClose, onCreated }: {
  storeSlug: string;
  /** cidade da loja, já preenchida no endereço */
  city: string;
  menu: MenuDoc;
  bands: DistanceBand[];
  settings: DeliverySettings;
  dining: DiningSettings;
  /** guardado (sem perder o que foi digitado) enquanto a conversa do cliente está na tela */
  hidden: boolean;
  onClose: () => void;
  onCreated: (code: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (hidden) return d.close();
    if (!d.open) d.showModal();
    d.querySelector<HTMLInputElement>("#no-phone")?.focus();
  }, [hidden]);

  const [canal, setCanal] = useState<"telefone" | "balcao">("telefone");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  // nome que veio do cadastro: sai quando o telefone muda; o digitado fica
  const autoName = useRef("");
  const [known, setKnown] = useState<string[]>([]);
  // endereço usado antes, escolhido; null = o do formulário
  const [saved, setSaved] = useState<string | null>(null);
  const empty: AddressFields = { street: "", number: "", complement: "", district: "", city, uf: "", reference: "" };
  const [addr, setAddr] = useState<AddressFields>(empty);
  const [cep, setCep] = useState("");
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  const [chosen, setType] = useState<"delivery" | "retirada">("delivery");
  // forma desligada em Configurações não é oferecida
  const type = !dining.delivery ? "retirada" : !dining.pickup ? "delivery" : chosen;
  const [distRes, setDistRes] = useState<Dist | null>(null);
  const [retry, setRetry] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  // item que acabou de entrar: pisca na lista
  const [added, setAdded] = useState<{ key: string; n: number } | null>(null);
  // item reaberto no popup para editar
  const [editing, setEditing] = useState<Line | null>(null);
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

  const set = (k: keyof AddressFields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setAddr((a) => ({ ...a, [k]: v, ...(k === "city" ? { uf: "" } : {}) }));
  };
  const typedAddress = useRef(false);
  useEffect(() => {
    typedAddress.current = !!(addr.street || addr.number);
  }, [addr.street, addr.number]);

  // cliente conhecido: nome e últimos endereços (o mais recente já vem escolhido)
  const digits = phone.replace(/\D/g, "");
  const changePhone = (v: string) => {
    const next = phoneMask(v);
    if (next.replace(/\D/g, "") !== digits) {
      if (name && name === autoName.current) setName("");
      setKnown([]);
      setSaved(null);
    }
    setPhone(next);
  };
  useEffect(() => {
    if (digits.length < 10) return;
    let stop = false;
    fetch(`/api/pedidos/cliente?loja=${encodeURIComponent(storeSlug)}&tel=${digits}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { cliente: { name: string; addresses: string[] } | null } | null) => {
        if (stop || !b?.cliente) return;
        setName((n) => {
          if (n) return n;
          autoName.current = b.cliente!.name;
          return b.cliente!.name;
        });
        setKnown(b.cliente.addresses);
        if (!typedAddress.current) setSaved(b.cliente.addresses[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [digits, storeSlug]);

  // CEP completo: a ViaCEP preenche rua, bairro e cidade; se falhar, segue à mão
  const cepDigits = cep.replace(/\D/g, "");
  const changeCep = (v: string) => {
    setCep(cepMask(v));
    setCepMsg(v.replace(/\D/g, "").length === 8 ? "Buscando o CEP…" : null);
  };
  useEffect(() => {
    if (cepDigits.length !== 8) return;
    let stop = false;
    fetch(`https://viacep.com.br/ws/${cepDigits}/json/`, { signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((b: { erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string }) => {
        if (stop) return;
        if (b.erro || !b.localidade) return setCepMsg("CEP não encontrado. Preencha o endereço abaixo.");
        setAddr((a) => ({ ...a, street: b.logradouro || a.street, district: b.bairro || a.district, city: b.localidade!, uf: b.uf ?? "" }));
        setCepMsg(null);
        document.getElementById(b.logradouro ? "no-number" : "no-street")?.focus();
      })
      .catch(() => !stop && setCepMsg("Não deu para buscar o CEP agora. Preencha o endereço abaixo."));
    return () => {
      stop = true;
    };
  }, [cepDigits]);

  // o texto que vai no pedido e o que vai para o mapa (o servidor tira o mesmo complemento e referência)
  const address = saved ?? composeAddress(addr);
  const complete = !!saved || !!(addr.street.trim() && addr.number.trim() && addr.city.trim());
  const base = type === "delivery" && complete ? geoText(address) : "";
  useEffect(() => {
    if (!base) return;
    let stop = false;
    // digitando, espera parar; endereço salvo calcula na hora
    const id = window.setTimeout(async () => {
      let res: Dist;
      try {
        const r = await fetch("/api/distancia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: storeSlug, endereco: base }) });
        const b = (await r.json().catch(() => ({}))) as { km?: number; endereco?: string; erro?: string };
        res = r.ok && typeof b.km === "number" ? { for: base, km: b.km, found: b.endereco ?? base } : { for: base, erro: b.erro ?? "Não foi possível calcular." };
      } catch {
        res = { for: base, erro: "Sem conexão para calcular a taxa." };
      }
      if (!stop) setDistRes(res);
    }, saved ? 0 : 900);
    return () => {
      stop = true;
      window.clearTimeout(id);
    };
  }, [base, saved, retry, storeSlug]);
  // resposta de um endereço que já mudou não vale
  const dist = distRes && distRes.for === base ? distRes : null;
  const km = dist?.km ?? null;

  const subtotal = lines.reduce((t, l) => t + l.qty * l.unitCents, 0);
  const units = lines.reduce((t, l) => t + l.qty, 0);
  const q = type === "delivery" && km !== null ? quote(bands, settings, km, subtotal) : null;
  const fee = q && q.ok ? q.feeCents : 0;
  const total = subtotal + fee;
  const changeCents = change.trim() ? parseCents(change) : null;

  // o que falta, na ordem da tela: [aviso, campo para onde o aviso leva]
  const needPhone = canal === "telefone" || type === "delivery" || !!digits;
  const problems = ([
    needPhone && (digits.length < 10 || digits.length > 11) && ["Falta o telefone com DDD", "no-phone"],
    name.trim().length < 2 && ["Falta o nome", "no-name"],
    type === "delivery" && !saved && !addr.street.trim() && ["Falta o endereço", "no-street"],
    type === "delivery" && !saved && !addr.number.trim() && ["Falta o número do endereço", "no-number"],
    type === "delivery" && !saved && !addr.city.trim() && ["Falta a cidade", "no-city"],
    type === "delivery" && complete && !dist && ["Calculando a taxa de entrega…", "no-address"],
    type === "delivery" && dist?.erro && ["Falta um endereço que o mapa encontre", saved ? "no-address" : "no-street"],
    q && !q.ok && ["Endereço fora da área de entrega", saved ? "no-address" : "no-street"],
    lines.length === 0 && ["Faltam os itens", "picker-q"],
    type === "delivery" && subtotal > 0 && subtotal < settings.minOrderCents && [`Falta chegar ao mínimo de ${money(settings.minOrderCents)}`, "picker-q"],
    !method && ["Falta a forma de pagamento", "no-method"],
    closed && clock?.next && when === null && ["Falta escolher quando o pedido entra", "no-when"],
    closed && !clock?.next && ["A loja está sem horário de abertura", "no-when"],
    method === "dinheiro" && changeCents !== null && changeCents < total && ["Falta um troco maior que o total", "no-change"],
  ].filter(Boolean)) as [string, string][];
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "center" });
    (el?.matches("input, select, button") ? el : el?.querySelector<HTMLElement>("input, select, button"))?.focus({ preventScroll: true });
  };

  const submit = useCallback(async () => {
    if (busy) return;
    if (problems.length) return goTo(problems[0][1]);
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
            distanceKm: type === "delivery" ? km : null,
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
  }, [busy, problems, storeSlug, canal, method, name, digits, type, address, km, q, closed, when, changeCents, lines, onCreated]);

  // Ctrl+Enter (ou Cmd+Enter) lança de qualquer campo
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.repeat) return;
      // com o popup do produto aberto, o atalho é dele
      if ((e.target as HTMLElement).closest?.("dialog.product-pop") || document.querySelector("dialog.product-pop[open]")) return;
      e.preventDefault();
      void submit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hidden, submit]);

  const add = (l: Line) => {
    setLines((ls) => {
      const same = ls.find((x) => x.key === l.key);
      return same ? ls.map((x) => (x === same ? { ...x, qty: x.qty + l.qty } : x)) : [...ls, l];
    });
    setAdded((a) => ({ key: l.key, n: (a?.n ?? 0) + 1 }));
  };
  /** item editado volta para o mesmo lugar; se ficou igual a outro, soma */
  const save = (l: Line) =>
    setLines((ls) => {
      const old = editing?.key;
      const twin = l.key !== old && ls.some((x) => x.key === l.key);
      return ls.flatMap((x) => (x.key === old ? (twin ? [] : [l]) : twin && x.key === l.key ? [{ ...x, qty: x.qty + l.qty }] : [x]));
    });
  const editProduct = editing && menu.products.find((p) => p.id === editing.pick.productId);
  // no computador a lista fica ao lado: rola até o item novo (no celular, não tira o atendente dos produtos)
  useEffect(() => {
    if (added && window.matchMedia("(min-width: 761px)").matches) ref.current?.querySelector(".no-lines li.is-new")?.scrollIntoView({ block: "nearest" });
  }, [added]);

  const field = (label: string, k: keyof AddressFields, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={`field no-f-${k}`}>
      <span>{label}</span>
      <input className="input" id={`no-${k}`} value={addr[k]} onChange={set(k)} {...props} />
    </label>
  );

  return (
    <dialog ref={ref} className="modal new-order" onClose={(e) => { if (!hidden && e.target === e.currentTarget) onClose(); }} aria-labelledby="no-title">
      <div className="modal-head">
        <h2 id="no-title">Novo pedido</h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Fechar"><IconX size={16} /></button>
      </div>
      <div className="no-cols">
        <div className="no-left">
          <ItemPicker menu={menu} onAdd={add} />
        </div>

        <div className="no-right">
          <section className="no-block no-b-client" aria-labelledby="no-h-client">
            <div className="no-block-head">
              <h3 id="no-h-client">Cliente</h3>
              <div className="seg" role="group" aria-label="Canal">
                <button type="button" className="btn" aria-pressed={canal === "telefone"} onClick={() => setCanal("telefone")}>Telefone</button>
                <button type="button" className="btn" aria-pressed={canal === "balcao"} onClick={() => { setCanal("balcao"); setType("retirada"); }}>Balcão</button>
              </div>
            </div>
            <div className="no-grid">
              <div className="field">
                <label htmlFor="no-phone">Telefone / WhatsApp{canal === "balcao" && type === "retirada" ? " (opcional)" : ""}</label>
                <span className="no-phone">
                  <IconWhatsApp size={16} />
                  <input className="input" id="no-phone" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => changePhone(e.target.value)} placeholder="(51) 99999-9999" />
                </span>
              </div>
              <label className="field">
                <span>Nome do cliente</span>
                <input className="input" id="no-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </div>
            <WhatsButton phone={digits} className="no-whats" />
          </section>

          <section className="no-block no-b-type" aria-labelledby="no-h-type">
            <h3 id="no-h-type">Retirada ou entrega</h3>
            <div className="seg no-seg" role="group" aria-label="Como recebe">
              {dining.delivery && <button type="button" className="btn" aria-pressed={type === "delivery"} onClick={() => setType("delivery")}>Entrega</button>}
              {dining.pickup && <button type="button" className="btn" aria-pressed={type === "retirada"} onClick={() => setType("retirada")}>Retira na loja</button>}
            </div>
          </section>

          {type === "delivery" && (
            <section className="no-block no-b-address" id="no-address" aria-labelledby="no-h-address">
              <h3 id="no-h-address">Endereço</h3>
              {known.length > 0 && (
                <div className="no-saved" role="radiogroup" aria-label="Endereços usados antes">
                  {known.map((a) => (
                    <label key={a}>
                      <input type="radio" name="no-saved" checked={saved === a} onChange={() => setSaved(a)} />
                      <span>{a}</span>
                    </label>
                  ))}
                  <label>
                    <input type="radio" name="no-saved" checked={saved === null} onChange={() => setSaved(null)} />
                    <span>Outro endereço</span>
                  </label>
                </div>
              )}
              {!saved && (
                <div className="no-grid">
                  <label className="field">
                    <span>CEP (opcional)</span>
                    <input className="input num" id="no-cep" inputMode="numeric" autoComplete="off" value={cep} onChange={(e) => changeCep(e.target.value)} placeholder="00000-000" />
                  </label>
                  <p className="no-cep-msg muted" role="status">{cepMsg}</p>
                  {field("Rua", "street", { maxLength: 80 })}
                  {field("Número", "number", { maxLength: 10, required: true, placeholder: "ou s/n" })}
                  {field("Complemento", "complement", { maxLength: 40, placeholder: "Apto, bloco, casa" })}
                  {field("Bairro", "district", { maxLength: 40 })}
                  {field("Cidade", "city", { maxLength: 40 })}
                  {field("Referência", "reference", { maxLength: Math.max(0, Math.min(60, ADDRESS_MAX - composeAddress({ ...addr, reference: "" }).length - 9)), placeholder: "Portão azul, perto da praça" })}
                </div>
              )}
              {base && !dist && <p className="notice" role="status">Calculando a taxa de entrega…</p>}
              {dist?.erro && (
                <p className="notice notice--alert" role="alert">
                  <span>{dist.erro}</span>
                  <button type="button" className="btn btn--sm" onClick={() => { setDistRes(null); setRetry((n) => n + 1); }}>Calcular de novo</button>
                </p>
              )}
              {q && dist && (
                <p className={`notice${q.ok ? " notice--ok" : " notice--alert"} no-fee`} role="status">
                  <span>
                    <strong>{q.ok ? `Entrega ${fee ? money(fee) : "grátis"}, ${q.band.etaMin} min.` : "Fora da área de entrega."}</strong> {dist.found}: {dist.km!.toLocaleString("pt-BR")} km.
                  </span>
                </p>
              )}
            </section>
          )}

          <section className="no-block no-b-items" aria-labelledby="no-h-items">
            <h3 id="no-h-items">Itens</h3>
            {lines.length === 0 ? (
              <p className="muted">Nenhum item ainda.</p>
            ) : (
              <ul className="no-lines">
                {lines.map((l) => (
                  <li key={added?.key === l.key ? `${l.key}#${added.n}` : l.key} className={added?.key === l.key ? "is-new" : undefined}>
                    <button type="button" className="no-line-edit" title="Editar item" aria-label={`Editar ${l.name}`} aria-haspopup="dialog" onClick={() => setEditing(l)}>
                      <strong>{l.name}</strong>
                      {l.detail && <small>{l.detail}</small>}
                    </button>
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
              {type === "delivery" && (<><dt>Entrega</dt><dd className="num">{km !== null ? (fee ? money(fee) : "grátis") : "falta o endereço"}</dd></>)}
              <dt><strong>Total</strong></dt><dd className="num"><strong>{money(total)}</strong></dd>
            </dl>
          </section>

          <section className="no-block no-b-pay" aria-labelledby="no-h-pay">
            <h3 id="no-h-pay">Pagamento na {type === "delivery" ? "entrega" : "retirada"}</h3>
            <div className="seg no-seg" id="no-method" role="group" aria-label="Forma de pagamento">
              <button type="button" className="btn" aria-pressed={method === "dinheiro"} onClick={() => setMethod("dinheiro")}>Dinheiro</button>
              <button type="button" className="btn" aria-pressed={method === "maquininha"} onClick={() => setMethod("maquininha")}>Maquininha</button>
            </div>
            {method === "dinheiro" && (
              <label className="field">
                <span>Troco para (opcional)</span>
                <input className="input" id="no-change" inputMode="decimal" value={change} onChange={(e) => setChange(e.target.value)} placeholder="0,00" />
              </label>
            )}
            {closed && (
              <fieldset className="plain-fieldset no-when" id="no-when">
                <legend>A loja está fechada. Quando o pedido entra?</legend>
                {clock.next ? (
                  <>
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
                  </>
                ) : (
                  <p className="muted">A loja está sem horário de abertura.</p>
                )}
              </fieldset>
            )}
          </section>
        </div>
      </div>

      <div className="no-foot">
        {error && <p className="notice notice--alert" role="alert">{error}</p>}
        {problems.length > 0 && <button type="button" className="no-missing" onClick={() => goTo(problems[0][1])}>{problems[0][0]}</button>}
        <div className="no-foot-row">
          <span className="no-foot-total">
            <small>Total{units ? `, ${units} ${units === 1 ? "item" : "itens"}` : ""}</small>
            <strong className="num">{money(total)}</strong>
          </span>
          <button type="button" className="btn btn--primary no-launch" disabled={problems.length > 0 || busy} aria-keyshortcuts="Control+Enter Meta+Enter" title="Atalho: Ctrl+Enter" onClick={() => void submit()}>
            {busy ? "Lançando…" : `Lançar pedido ${money(total)}`}
            <Kbd>Ctrl+Enter</Kbd>
          </button>
        </div>
      </div>
      {editing && editProduct && !hidden && <ItemPopup key={editing.key} menu={menu} product={editProduct} initial={editing} onDone={save} onClose={() => setEditing(null)} />}
    </dialog>
  );
}
