"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { IconSearch, IconX } from "@/components/icons";
import { WhatsButton, WhatsContext } from "@/components/whats-button";
import type { Inbox } from "@/lib/whatsapp/types";
import { downloadCsv } from "@/lib/csv-download";
import { centsToInput, money, parseCents, signedMoney } from "@/lib/money";
import type { Statement } from "@/lib/data/loyalty";
import { cleanTag, reservedTag } from "@/lib/customer-tags";
import type { Customer, CustomerSegment } from "@/lib/types";

const SEG: Record<CustomerSegment, { label: string; cls: string }> = {
  recorrente: { label: "Recorrente", cls: "tag--ok" },
  primeiro: { label: "Primeiro pedido", cls: "tag--muted" },
  sumido: { label: "Sumido", cls: "tag--alert" },
  novo_contato: { label: "Novo contato", cls: "tag--accent" },
  importado: { label: "Importado", cls: "tag--muted" },
};

type FilterId = "todos" | "promocoes" | CustomerSegment;
const inFilter = (c: Customer, f: FilterId) => f === "todos" || (f === "promocoes" ? c.marketingOptIn : c.segment === f);

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "recorrente", label: "Recorrentes" },
  { id: "primeiro", label: "Primeiro pedido" },
  { id: "sumido", label: "Sumidos há 90 dias" },
  { id: "novo_contato", label: "Novos contatos" },
  { id: "importado", label: "Importados" },
  { id: "promocoes", label: "Aceitam promoções" },
];

type Origin = NonNullable<Customer["source"]>;
const ORIGIN: Record<Origin, string> = { cardapio: "Cardápio", loja: "Balcão ou telefone", whatsapp: "WhatsApp", brendi: "Brendi", planilha: "Planilha" };
// quem já era cliente e ganhou histórico do Brendi também aparece no filtro Brendi
const fromOrigin = (c: Customer, o: Origin | "") => !o || c.source === o || (o === "brendi" && !!c.before);

/** Saldo e extrato de cashback; o Administrador ajusta com motivo. */
function Loyalty({ phone, admin }: { phone: string; admin: boolean }) {
  const tel = phone.replace(/\D/g, "");
  const [data, setData] = useState<Statement | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let stop = false;
    fetch(`/api/clientes/fidelidade?tel=${tel}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const d = (await r.json()) as Statement;
        if (!stop) setData(d);
      })
      .catch(() => !stop && setErro("Não deu para ler o saldo agora."));
    return () => {
      stop = true;
    };
  }, [tel, version]);

  async function adjust(sign: 1 | -1) {
    const cents = parseCents(value);
    if (!cents || cents < 0) return setErro("Informe o valor do ajuste.");
    if (reason.trim().length < 3) return setErro("Escreva o motivo do ajuste.");
    setBusy(true);
    setErro(null);
    const res = await fetch("/api/clientes/fidelidade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telefone: tel, centavos: sign * cents, motivo: reason }) });
    setBusy(false);
    if (!res.ok) return setErro((await res.json().catch(() => ({}))).erro ?? "Não deu para ajustar.");
    setValue("");
    setReason("");
    setVersion((v) => v + 1);
  }

  return (
    <section>
      <h3>Cashback</h3>
      {!data ? (
        <p className="muted">{erro ?? "Carregando…"}</p>
      ) : (
        <>
          <p><span className="loy-balance num">{money(data.balanceCents)}</span>{data.nextExpiry && <span className="muted"> a primeira parte vence em {day(data.nextExpiry)}</span>}</p>
          {data.rows.length === 0 ? (
            <p className="muted">Nenhum lançamento.</p>
          ) : (
            <ul className="loy-ledger">
              {data.rows.map((r) => (
                <li key={r.id}>
                  <span>
                    {KIND[r.kind] ?? r.kind}: {r.reason}
                    <small>{day(r.createdAt)}, por {r.actor}{r.kind === "credito" && r.expiresAt ? `, vale até ${day(r.expiresAt)}` : ""}</small>
                  </span>
                  <strong className="num">{signedMoney(r.amountCents)}</strong>
                </li>
              ))}
            </ul>
          )}
          {admin && (
            <>
              <div className="loy-adjust">
                <label className="field">
                  <span>Valor do ajuste (R$)</span>
                  <input className="input num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
                </label>
                <label className="field">
                  <span>Motivo</span>
                  <input className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <button type="button" className="btn" disabled={busy} onClick={() => void adjust(1)}>Somar</button>
                <button type="button" className="btn" disabled={busy} onClick={() => void adjust(-1)}>Tirar</button>
              </div>
              {erro && <p className="field-error" role="alert">{erro}</p>}
            </>
          )}
        </>
      )}
    </section>
  );
}

function Detail({ c, admin, onClose }: { c: Customer; admin: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const b = c.before;
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="cli-title">
      <div className="modal-head">
        <h2 id="cli-title">{c.name || "Sem nome"}</h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => ref.current?.close()} aria-label="Fechar"><IconX size={16} /></button>
      </div>
      <div className="modal-body">
        <dl className="cli-facts">
          <div><dt>WhatsApp</dt><dd className="num cli-phone">{c.phone}<WhatsButton phone={c.phone} name={c.name} compact /></dd></div>
          {c.email && <div><dt>E-mail</dt><dd>{c.email}</dd></div>}
          {c.source && <div><dt>Origem</dt><dd>{ORIGIN[c.source]}</dd></div>}
          <div><dt>Promoções</dt><dd>{c.marketingOptIn ? "Aceita" : "Não aceitou"}</dd></div>
          {!!c.tags?.length && <div><dt>Etiquetas</dt><dd>{c.tags.join(", ")}</dd></div>}
        </dl>
        <section>
          <h3>No Fornum</h3>
          <dl className="cli-facts">
            <div><dt>Pedidos</dt><dd>{c.orders}</dd></div>
            <div><dt>Último pedido</dt><dd>{c.lastOrder ?? "Nenhum"}</dd></div>
            {c.orders > 0 && <div><dt>Ticket médio</dt><dd>{money(c.avgTicketCents)}</dd></div>}
            {c.orders > 0 && <div><dt>Total gasto</dt><dd>{money(c.totalCents)}</dd></div>}
          </dl>
        </section>
        <Loyalty phone={c.phone} admin={admin} />
        {b && (
          <section>
            <h3>Antes do Fornum (Brendi)</h3>
            <dl className="cli-facts">
              <div><dt>Pedidos</dt><dd>{b.orders ?? "Não informado"}</dd></div>
              <div><dt>Último pedido</dt><dd>{b.lastOrder ?? "Não informado"}</dd></div>
              <div><dt>Segmento</dt><dd>{b.segment ?? "Sem segmento"}</dd></div>
              <div><dt>Produtos favoritos</dt><dd>{b.products ?? "Não informado"}</dd></div>
            </dl>
          </section>
        )}
      </div>
    </dialog>
  );
}

const PAGE = 100;

const KIND: Record<string, string> = { credito: "Crédito", uso: "Uso", estorno: "Estorno", vencimento: "Vencimento", ajuste: "Ajuste" };
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" });
// só cadastro salvo no banco recebe etiqueta (os de exemplo não)
const saved = (c: Customer) => /^[0-9a-f]{8}-/.test(c.id);

/** Planilha com a lista como está filtrada. Nome e Telefone são as colunas que a importação lê. */
function exportList(list: Customer[]) {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  downloadCsv(`clientes-${today}.csv`, [
    ["Nome", "Telefone", "E-mail", "Pedidos", "Último pedido", "Ticket médio (R$)", "Total gasto (R$)", "Situação", "Origem", "Etiquetas", "Aceita promoções", "Aceitou em", "Pedidos antes do Fornum", "Último pedido antes do Fornum"],
    ...list.map((c) => [
      c.name,
      c.phone,
      c.email ?? "",
      c.orders,
      c.lastOrder ?? "",
      c.orders ? centsToInput(c.avgTicketCents) : "",
      c.orders ? centsToInput(c.totalCents) : "",
      SEG[c.segment].label,
      c.source ? ORIGIN[c.source] : "",
      c.tags?.join(", ") ?? "",
      c.marketingOptIn ? "Sim" : "Não",
      c.marketingOptIn && c.optInAt ? new Date(c.optInAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "",
      c.before?.orders ?? "",
      c.before?.lastOrder ?? "",
    ]),
  ]);
}

/** Barra do Administrador: põe ou tira etiqueta dos selecionados. */
function TagBar({ ids, tags, onDone }: { ids: string[]; tags: string[]; onDone: () => void }) {
  const router = useRouter();
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const name = cleanTag(tag);

  async function send(remove: boolean) {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/clientes/etiquetas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, etiqueta: name, remover: remove }) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string; total?: number };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para concluir.");
      setMsg({ ok: `${remove ? "Etiqueta removida de" : "Etiqueta aplicada a"} ${b.total} ${b.total === 1 ? "cliente" : "clientes"}.` });
      router.refresh();
    } catch (e) {
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para concluir." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel cli-tagbar">
      <strong className="num">{ids.length} {ids.length === 1 ? "selecionado" : "selecionados"}</strong>
      <input className="input" list="cli-tags" value={tag} maxLength={40} placeholder="Nome da etiqueta" aria-label="Nome da etiqueta" onChange={(e) => setTag(e.target.value)} />
      <datalist id="cli-tags">{tags.filter((t) => !reservedTag(t)).map((t) => <option key={t} value={t} />)}</datalist>
      <button type="button" className="btn btn--primary" disabled={busy || !name} onClick={() => void send(false)}>Aplicar</button>
      <button type="button" className="btn" disabled={busy || !name} onClick={() => void send(true)}>Tirar</button>
      <button type="button" className="btn btn--ghost" onClick={onDone}>Limpar seleção</button>
      {msg.ok && <span role="status">{msg.ok}</span>}
      {msg.erro && <span className="field-error" role="alert">{msg.erro}</span>}
    </div>
  );
}

export function CustomerList({ customers, admin }: { customers: Customer[]; admin: boolean }) {
  const empty = useSearchParams().get("estado") === "vazio";
  const all = empty ? [] : customers;
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<(typeof FILTERS)[number]["id"]>("todos");
  const [origin, setOrigin] = useState<Origin | "">("");
  const [tag, setTag] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Customer | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // API oficial conectada: quem já tem conversa abre dentro do Fornum, em Pedidos
  const router = useRouter();
  const [contacts, setContacts] = useState<Inbox["contacts"]>();
  useEffect(() => {
    fetch("/api/conversas", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: Inbox | null) => setContacts(b?.contacts))
      .catch(() => undefined);
  }, []);
  const term = q.trim().toLowerCase();
  const origins = (Object.keys(ORIGIN) as Origin[]).filter((o) => all.some((c) => fromOrigin(c, o)));
  const tags = [...new Set(all.flatMap((c) => c.tags ?? []))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const ofOrigin = all.filter((c) => fromOrigin(c, origin) && (!tag || c.tags?.includes(tag)));
  const list = ofOrigin.filter(
    (c) => inFilter(c, seg) && (!term || c.name.toLowerCase().includes(term) || c.phone.replace(/\D/g, "").includes(term.replace(/\D/g, "") || "§")),
  );

  return (
    <WhatsContext.Provider value={{ contacts, onChat: (id) => router.push(`/loja/pedidos?conversa=${id}`) }}>
      <div className="filters">
        <label className="sr-only" htmlFor="busca-cliente">Buscar cliente por nome ou telefone</label>
        <span className="wa-search-box" style={{ flex: "0 1 280px" }}>
          <IconSearch size={14} />
          <input id="busca-cliente" type="search" className="input" style={{ paddingLeft: 28 }} placeholder="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        {origins.length > 1 && (
          <select className="input cli-origin" aria-label="Filtrar por origem" value={origin} onChange={(e) => { setOrigin(e.target.value as Origin | ""); setPicked(new Set()); }}>
            <option value="">Todas as origens</option>
            {origins.map((o) => <option key={o} value={o}>{ORIGIN[o]}</option>)}
          </select>
        )}
        {tags.length > 0 && (
          <select className="input cli-origin" aria-label="Filtrar por etiqueta" value={tag} onChange={(e) => { setTag(e.target.value); setPicked(new Set()); }}>
            <option value="">Todas as etiquetas</option>
            {tags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <div className="seg cli-seg" role="group" aria-label="Filtrar por situação">
          {FILTERS.filter((f) => f.id !== "importado" || all.some((c) => c.segment === "importado")).map((f) => (
            <button key={f.id} type="button" className="btn btn--ghost" aria-pressed={seg === f.id} onClick={() => setSeg(f.id)}>
              {f.label} <span className="muted num">{ofOrigin.filter((c) => inFilter(c, f.id)).length}</span>
            </button>
          ))}
        </div>
        {admin && (
          <button type="button" className="btn" disabled={!list.length} onClick={() => exportList(list)}>
            Exportar lista <span className="muted num">{list.length}</span>
          </button>
        )}
      </div>

      {admin && list.some(saved) && (
        <button type="button" className="link-btn" onClick={() => setPicked(new Set(list.filter(saved).map((c) => c.id)))}>
          Selecionar os {list.filter(saved).length} desta lista para etiquetar
        </button>
      )}
      {picked.size > 0 && <TagBar ids={[...picked]} tags={tags} onDone={() => setPicked(new Set())} />}

      {all.length === 0 ? (
        <div className="panel empty">Ainda não há clientes. Cada pessoa que pedir ou escrever no WhatsApp da loja entra aqui pelo telefone.</div>
      ) : list.length === 0 ? (
        <div className="panel empty">Ninguém encontrado com esse filtro.</div>
      ) : (
        <div className="table-wrap">
          <table className="table cli-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>WhatsApp</th>
                <th className="r">Pedidos</th>
                <th className="r">Último pedido</th>
                <th className="r">Ticket médio</th>
                <th className="r">Total gasto</th>
                <th>Promoções</th>
                <th>Situação</th>
                <th><span className="sr-only">Conversa</span></th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="cli-name">
                      {admin && saved(c) && (
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${c.name || c.phone}`}
                          checked={picked.has(c.id)}
                          onChange={() => setPicked((p) => { const next = new Set(p); if (!next.delete(c.id)) next.add(c.id); return next; })}
                        />
                      )}
                      <button type="button" className="cell-link" onClick={() => setOpen(c)}><strong>{c.name || "Sem nome"}</strong></button>
                    </span>
                    {c.email && <small className="cell-sub">{c.email}</small>}
                    {c.source === "cardapio" && <small className="cell-sub">Cadastro no cardápio</small>}
                    {c.before && <small className="cell-sub">Veio do Brendi</small>}
                    {!!c.tags?.length && <span className="cli-tags">{c.tags.map((t) => <span key={t} className="tag tag--muted">{t}</span>)}</span>}
                  </td>
                  <td className="num"><span className="cli-phone">{c.phone}<WhatsButton phone={c.phone} name={c.name} compact /></span></td>
                  <td className="r" data-label="Pedidos">
                    {c.orders}
                    {!!c.before?.orders && <small className="cell-sub">antes: {c.before.orders}</small>}
                  </td>
                  <td className="r" data-label="Último pedido">
                    {c.lastOrder ?? <span className="muted">{c.segment === "importado" ? "nenhum no Fornum" : "nunca pediu"}</span>}
                    {!c.lastOrder && c.before?.lastOrder && <small className="cell-sub">antes: {c.before.lastOrder}</small>}
                  </td>
                  <td className="r" data-label="Ticket médio">{c.orders ? money(c.avgTicketCents) : "—"}</td>
                  <td className="r" data-label="Total gasto">{c.orders ? money(c.totalCents) : "—"}</td>
                  <td data-label="Promoções">
                    {c.marketingOptIn ? (
                      <span className="tag tag--ok" title={c.optInAt ? `Aceitou em ${new Date(c.optInAt).toLocaleString("pt-BR")}: ${c.optInText ?? ""}` : undefined}>Aceita</span>
                    ) : (
                      <span className="muted">Não</span>
                    )}
                  </td>
                  <td><span className={`tag ${SEG[c.segment].cls}`}>{SEG[c.segment].label}</span></td>
                  <td><Link href="/loja/pedidos" aria-label={`Abrir conversa com ${c.name || c.phone}`}>Conversa</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list.length > limit && (
        <button type="button" className="btn cli-more" onClick={() => setLimit(limit + PAGE)}>Mostrar mais ({list.length - limit} restantes)</button>
      )}
      {open && <Detail c={open} admin={admin} onClose={() => setOpen(null)} />}

      <section className="notes">
        <p className="notice"><span><strong>Sumido</strong> é quem pediu antes e está há mais de 90 dias sem pedir. É a lista para chamar de volta, uma pessoa por vez, pela conversa do WhatsApp.</span></p>
        <p className="notice"><span><strong>Aceitam promoções</strong> são os clientes que marcaram a caixa no cadastro. Só eles podem receber ofertas por WhatsApp ou e-mail; os outros recebem apenas os avisos do pedido. Passe o mouse em Aceita para ver quando e com que texto aceitaram.</span></p>
        <p className="notice"><span><strong>Novo contato</strong> é quem escreveu no WhatsApp e ainda não pediu. Aparece igual na lista de conversas do gestor de pedidos.</span></p>
      </section>
    </WhatsContext.Provider>
  );
}

