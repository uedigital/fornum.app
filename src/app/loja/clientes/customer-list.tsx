"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconSearch } from "@/components/icons";
import { money } from "@/lib/money";
import type { Customer, CustomerSegment } from "@/lib/types";

const SEG: Record<CustomerSegment, { label: string; cls: string }> = {
  recorrente: { label: "Recorrente", cls: "tag--ok" },
  primeiro: { label: "Primeiro pedido", cls: "tag--muted" },
  sumido: { label: "Sumido", cls: "tag--alert" },
  novo_contato: { label: "Novo contato", cls: "tag--accent" },
};

type FilterId = "todos" | "promocoes" | CustomerSegment;
const inFilter = (c: Customer, f: FilterId) => f === "todos" || (f === "promocoes" ? c.marketingOptIn : c.segment === f);

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "recorrente", label: "Recorrentes" },
  { id: "primeiro", label: "Primeiro pedido" },
  { id: "sumido", label: "Sumidos há 90 dias" },
  { id: "novo_contato", label: "Novos contatos" },
  { id: "promocoes", label: "Aceitam promoções" },
];

export function CustomerList({ customers }: { customers: Customer[] }) {
  const empty = useSearchParams().get("estado") === "vazio";
  const all = empty ? [] : customers;
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<(typeof FILTERS)[number]["id"]>("todos");
  const term = q.trim().toLowerCase();
  const list = all.filter(
    (c) => inFilter(c, seg) && (!term || c.name.toLowerCase().includes(term) || c.phone.replace(/\D/g, "").includes(term.replace(/\D/g, "") || "§")),
  );

  return (
    <>
      <div className="filters">
        <label className="sr-only" htmlFor="busca-cliente">Buscar cliente por nome ou telefone</label>
        <span className="wa-search-box" style={{ flex: "0 1 280px" }}>
          <IconSearch size={14} />
          <input id="busca-cliente" type="search" className="input" style={{ paddingLeft: 28 }} placeholder="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        <div className="seg" role="group" aria-label="Filtrar por situação">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className="btn btn--ghost" aria-pressed={seg === f.id} onClick={() => setSeg(f.id)}>
              {f.label} <span className="muted num">{all.filter((c) => inFilter(c, f.id)).length}</span>
            </button>
          ))}
        </div>
      </div>

      {all.length === 0 ? (
        <div className="panel empty">Ainda não há clientes. Cada pessoa que pedir ou escrever no WhatsApp da loja entra aqui pelo telefone.</div>
      ) : list.length === 0 ? (
        <div className="panel empty">Ninguém encontrado com esse filtro.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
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
              {list.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    {c.email && <small className="cell-sub">{c.email}</small>}
                    {c.source === "cardapio" && <small className="cell-sub">Cadastro no cardápio</small>}
                  </td>
                  <td className="num">{c.phone}</td>
                  <td className="r">{c.orders}</td>
                  <td className="r">{c.lastOrder ?? <span className="muted">nunca pediu</span>}</td>
                  <td className="r">{c.orders ? money(c.avgTicketCents) : "—"}</td>
                  <td className="r">{c.orders ? money(c.totalCents) : "—"}</td>
                  <td>
                    {c.marketingOptIn ? (
                      <span className="tag tag--ok" title={c.optInAt ? `Aceitou em ${new Date(c.optInAt).toLocaleString("pt-BR")}: ${c.optInText ?? ""}` : undefined}>Aceita</span>
                    ) : (
                      <span className="muted">Não</span>
                    )}
                    {/^[0-9a-f-]{36}$/.test(c.id) && <AdsOptOut id={c.id} initial={!!c.adsOptOut} name={c.name} />}
                  </td>
                  <td><span className={`tag ${SEG[c.segment].cls}`}>{SEG[c.segment].label}</span></td>
                  <td><Link href="/loja/pedidos" aria-label={`Abrir conversa com ${c.name}`}>Conversa</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="notes">
        <p className="notice"><span><strong>Sumido</strong> é quem pediu antes e está há mais de 90 dias sem pedir. É a lista para chamar de volta, uma pessoa por vez, pela conversa do WhatsApp.</span></p>
        <p className="notice"><span><strong>Aceitam promoções</strong> são os clientes que marcaram a caixa no cadastro. Só eles podem receber ofertas por WhatsApp ou e-mail; os outros recebem apenas os avisos do pedido. Passe o mouse em Aceita para ver quando e com que texto aceitaram.</span></p>
        <p className="notice"><span><strong>Anúncios: não enviar</strong> é para o cliente que pediu para os pedidos dele não irem ao Meta e ao TikTok. Clique em “Anúncios: medir” embaixo do nome da coluna Promoções para marcar. Só o Administrador muda.</span></p>
        <p className="notice"><span><strong>Novo contato</strong> é quem escreveu no WhatsApp e ainda não pediu. Aparece igual na lista de conversas do gestor de pedidos.</span></p>
      </section>
    </>
  );
}

/** Cliente pediu para não ter os pedidos enviados ao Meta e ao TikTok (política de privacidade, itens 6 e 7). */
function AdsOptOut({ id, initial, name }: { id: string; initial: boolean; name: string }) {
  const [off, setOff] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/configuracoes/clientes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, naoEnviar: !off }) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      setOff(!off);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não deu para salvar.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <small className="cell-sub">
      <button type="button" className="link-btn" disabled={busy} onClick={toggle} aria-label={off ? `Voltar a medir os anúncios nos pedidos de ${name}` : `Não enviar os pedidos de ${name} ao Meta e ao TikTok`}>
        {off ? "Anúncios: não enviar" : "Anúncios: medir"}
      </button>
      {err && <span className="field-error"> {err}</span>}
    </small>
  );
}
