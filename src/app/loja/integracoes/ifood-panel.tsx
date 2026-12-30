"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconCheck } from "@/components/icons";
import type { IfoodSteps } from "@/lib/data/flags";
import type { IfoodEventError, IfoodLink } from "@/lib/ifood/stores";
import { Card, CopyButton } from "./card";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export interface PdvCategory { id: string; name: string; products: { id: string; name: string; code: string }[] }

function Step({ n, title, done, current, locked, children }: { n: number; title: string; done: boolean; current: boolean; locked: boolean; children: React.ReactNode }) {
  return (
    <li className={`int-step${done ? " int-step--done" : ""}${current ? " int-step--now" : ""}${locked ? " int-step--locked" : ""}`} aria-current={current ? "step" : undefined}>
      <span className="int-step-n" aria-hidden="true">{n}</span>
      <div className="int-step-body">
        <h4><span className="sr-only">Passo {n}: </span>{title}{done && <span className="tag tag--ok"><IconCheck size={12} /> Feito</span>}</h4>
        {locked ? <p className="muted">Disponível quando a integração for liberada.</p> : children}
      </div>
    </li>
  );
}

function PdvList({ categories }: { categories: PdvCategory[] }) {
  const [q, setQ] = useState("");
  const shown = categories
    .map((c) => ({ ...c, products: c.products.filter((p) => plain(p.name).includes(plain(q.trim()))) }))
    .filter((c) => c.products.length);
  const all = categories.flatMap((c) => c.products.map((p) => `${p.name}: ${p.code}`)).join("\n");
  if (!categories.length) return <p className="muted">O cardápio ainda não tem produtos. Cadastre em Cardápio e os códigos aparecem aqui.</p>;
  return (
    <div className="pdv">
      <div className="pdv-tools">
        <label className="field">
          <span className="sr-only">Buscar produto por nome</span>
          <input className="input" type="search" placeholder="Buscar produto por nome" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <CopyButton text={all} what="(lista de produtos e códigos)" label="Copiar todos" />
      </div>
      <div className="pdv-list">
        {shown.map((c) => (
          <div key={c.id}>
            <h5>{c.name}</h5>
            <ul>
              {c.products.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <code>{p.code}</code>
                  <CopyButton text={p.code} what={`o código de ${p.name}`} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!shown.length && <p className="muted">Nenhum produto com esse nome.</p>}
      </div>
    </div>
  );
}

export function IfoodPanel({ credentials, link, status, errors, job, steps, categories }: {
  credentials: boolean;
  link: IfoodLink | null;
  status: { ok: boolean; text: string } | null;
  errors: IfoodEventError[];
  job: { on: boolean; why?: string };
  steps: IfoodSteps;
  categories: PdvCategory[];
}) {
  const router = useRouter();
  const [merchantId, setMerchantId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ step?: number; ok?: string; erro?: string }>({});
  const [leaving, setLeaving] = useState(false);
  // o interruptor responde na hora; o servidor confirma depois
  const [auto, setAuto] = useState<boolean | null>(null);
  const [minutes, setMinutes] = useState<string | null>(null);
  const send = async (step: number, body: object, ok: string) => {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/ifood", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      setMsg({ step, ok });
      setLeaving(false);
      router.refresh();
    } catch (e) {
      setAuto(null);
      setMsg({ step, erro: e instanceof Error ? e.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };
  const note = (step: number) =>
    msg.step === step && (
      <>
        {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
        {msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}
      </>
    );
  const mark = (step: number, passo: keyof IfoodSteps, label: string) => (
    <div><button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send(step, { acao: "passo", passo }, "Passo marcado.")}>{label}</button></div>
  );

  const done = [!!link || !!steps.autorizado, !!link, !!link && !!steps.aceite];
  done.push(done.every(Boolean));
  const current = credentials ? done.indexOf(false) + 1 : 0;
  const step = (n: number) => ({ n, done: done[n - 1] && credentials, current: current === n, locked: !credentials });

  const unlink = link && (leaving ? (
    <div className="conv-token-row">
      <span>Desvincular a loja do iFood?</span>
      <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void send(4, { acao: "desvincular" }, "Loja desvinculada.")}>Sim, desvincular</button>
      <button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(false)}>Cancelar</button>
    </div>
  ) : (
    <div><button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(true)}>Desvincular</button></div>
  ));

  return (
    <Card title="iFood" brands={["ifood"]} state={credentials && link ? "ok" : "falta"}>
      <p className="muted">Seu cardápio no iFood pode ser diferente do cardápio do Fornum. Os pedidos chegam com os nomes e preços do iFood, aparecem no quadro e na cozinha e saem na impressão.</p>
      {!credentials && <p className="notice">A integração com o iFood ainda está sendo liberada pelo iFood.</p>}
      <ol className="int-steps">
        <Step {...step(1)} title="Autorize o Fornum no iFood">
          <p>Entre no Portal do Parceiro do iFood com o login de Gestor (dono da loja), abra a área de aplicativos e integrações e autorize o app Fornum.</p>
          <div className="conv-token-row">
            <a className="btn btn--sm" href="https://portal.ifood.com.br" target="_blank" rel="noopener noreferrer">Abrir o Portal do Parceiro</a>
            {!done[0] && mark(1, "autorizado", "Já autorizei")}
          </div>
          {note(1)}
        </Step>

        <Step {...step(2)} title="Informe o ID da loja">
          {link ? (
            <dl className="kv-list">
              <dt>Loja no iFood</dt>
              <dd>{link.merchantName || "Sem nome"}<br /><small className="muted">ID {link.merchantId}</small></dd>
              <dt>Vinculada</dt>
              <dd>{when(link.linkedAt)}{link.linkedBy ? `, por ${link.linkedBy}` : ""}</dd>
            </dl>
          ) : (
            <>
              <p>No Portal do Parceiro, abra Minha loja e depois Loja (os dados da loja), copie o ID da loja e cole aqui.</p>
              <form className="conv-token-row" onSubmit={(e) => { e.preventDefault(); void send(2, { acao: "vincular", merchantId }, "Loja vinculada."); }}>
                <label className="field">
                  <span className="sr-only">ID da loja no iFood</span>
                  <input className="input" autoComplete="off" spellCheck={false} placeholder="Cole o ID da loja" value={merchantId} onChange={(e) => setMerchantId(e.target.value)} />
                </label>
                <button type="submit" className="btn btn--primary" disabled={busy || !merchantId.trim()}>{busy ? "Conferindo…" : "Vincular"}</button>
              </form>
            </>
          )}
          {note(2)}
        </Step>

        <Step {...step(3)} title="Escolha como aceitar">
          <p>O iFood cancela o pedido que não for confirmado em 8 minutos. Com o aceite automático ligado, o Fornum confirma assim que o pedido chega.</p>
          {link ? (
            <>
              <label className="check">
                <input type="checkbox" checked={auto ?? link.autoAccept} disabled={busy} onChange={(e) => (setAuto(e.target.checked), void send(3, { acao: "aceite", aceite: e.target.checked }, e.target.checked ? "Aceite automático ligado." : "Aceite automático desligado."))} />
                <span>Aceite automático</span>
              </label>
              {!steps.aceite && !link.autoAccept && mark(3, "aceite", "Vou aceitar cada pedido no quadro")}
              <form className="conv-token-row" noValidate onSubmit={(e) => { e.preventDefault(); void send(3, { acao: "pronto", minutos: (minutes ?? String(link.readyMin)).trim() }, "Tempo salvo."); }}>
                <label className="int-minutes">
                  Marcar como pronto automaticamente depois de
                  <input className="input num" type="number" inputMode="numeric" min={3} max={60} step={1} value={minutes ?? link.readyMin} onChange={(e) => setMinutes(e.target.value)} />
                  minutos do aceite
                </label>
                <button type="submit" className="btn btn--sm" disabled={busy}>Salvar</button>
              </form>
              <p className="muted">O iFood chama o entregador e avisa o cliente quando o pedido fica pronto. Se a cozinha terminar antes, marque pronto na cozinha.</p>
            </>
          ) : (
            <p className="muted">Vincule a loja no passo 2 para escolher.</p>
          )}
          {note(3)}
        </Step>

        <Step {...step(4)} title="Pronto">
          {link ? (
            <>
              <dl className="kv-list">
                {status && (
                  <>
                    <dt>Situação no iFood</dt>
                    <dd><span className={`tag ifood-status ${status.ok ? "tag--ok" : "tag--alert"}`}>{status.text}</span></dd>
                  </>
                )}
                <dt>Busca automática</dt>
                <dd>{job.on ? <span className="tag tag--ok">Ligada no Supabase, a cada 30 s</span> : <span className="tag ifood-status">Desligada: {job.why}. Com o quadro de pedidos ou a cozinha abertos, a busca continua.</span>}</dd>
              </dl>
              {errors.length > 0 && (
                <>
                  <div className="conv-list-head">
                    <strong>Últimos eventos com erro</strong>
                    <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send(4, { acao: "reprocessar" }, "Eventos processados de novo.")}>Reprocessar</button>
                  </div>
                  <ul className="conv-list">
                    {errors.map((e) => (
                      <li key={e.id}>
                        <span><strong>{e.code}</strong> <span className="muted">pedido {e.orderId?.slice(0, 8) ?? "sem número"}</span></span>
                        <span className="tag tag--alert">{e.attempts} {e.attempts === 1 ? "tentativa" : "tentativas"}</span>
                        <small className="muted num">{when(e.at)}</small>
                        <small className="field-error conv-err">{e.error}</small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {unlink}
            </>
          ) : (
            <p className="muted">Depois de vincular a loja, a situação dela no iFood aparece aqui.</p>
          )}
          {note(4)}
        </Step>
      </ol>
      <details className="int-help">
        <summary>Opcional: relatórios por produto</summary>
        <p className="muted">Não precisa fazer nada disso para receber pedidos. Quando um item do iFood tem par com um produto do Fornum, as vendas dele entram no custo por produto (ficha técnica) do Financeiro. O par é automático quando o nome é igual. Se o nome for diferente, coloque o código abaixo no campo “código PDV” do item no iFood.</p>
        <PdvList categories={categories} />
      </details>
      {/* credenciais retiradas com a loja ainda vinculada: dá para desvincular */}
      {!credentials && unlink}
      {!link && note(4)}
    </Card>
  );
}
