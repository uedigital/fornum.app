"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconCheck } from "@/components/icons";
import type { Food99Steps } from "@/lib/data/flags";
import type { OdEventError, OdLink } from "@/lib/delivery-apps/stores";
import { Card, CopyButton } from "./card";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const WEBHOOK = "https://www.fornum.com.br/api/99food/webhook";

function Step({ n, title, done, current, children }: { n: number; title: string; done: boolean; current: boolean; children: React.ReactNode }) {
  return (
    <li className={`int-step${done ? " int-step--done" : ""}${current ? " int-step--now" : ""}`} aria-current={current ? "step" : undefined}>
      <span className="int-step-n" aria-hidden="true">{n}</span>
      <div className="int-step-body">
        <h4><span className="sr-only">Passo {n}: </span>{title}{done && <span className="tag tag--ok"><IconCheck size={12} /> Feito</span>}</h4>
        {children}
      </div>
    </li>
  );
}

export function Food99Panel({ credentials, shopId, link, errors, job, steps }: {
  credentials: boolean;
  shopId: string;
  link: OdLink | null;
  errors: OdEventError[];
  job: { on: boolean; why?: string };
  steps: Food99Steps;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ step?: number; ok?: string; erro?: string }>({});
  const [leaving, setLeaving] = useState(false);
  const [auto, setAuto] = useState<boolean | null>(null);
  const [minutes, setMinutes] = useState<string | null>(null);
  const send = async (step: number, body: object, ok: string) => {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/99food", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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
  const mark = (step: number, passo: keyof Food99Steps, label: string) => (
    <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send(step, { acao: "passo", passo }, "Passo marcado.")}>{label}</button>
  );

  // loja já vinculada: os passos de cadastro ficaram para trás
  const done = [!!link || !!steps.conta, !!link || !!steps.teste, !!link || !!steps.homologado, credentials, !!link && credentials];
  const current = done.indexOf(false) + 1;
  const step = (n: number) => ({ n, done: done[n - 1], current: current === n });

  return (
    <Card title="99Food" brands={["99food"]} state={credentials && link ? "ok" : "falta"}>
      <p className="muted">Os pedidos chegam com os nomes e preços da 99Food, aparecem no mesmo quadro e na cozinha e saem na impressão. Seu cardápio na 99Food pode ser diferente do cardápio do Fornum.</p>
      <ol className="int-steps">
        <Step {...step(1)} title="Crie a conta de desenvolvedor">
          <p>No portal da 99Food (Open Platform), cadastre a conta de parceiro e envie a qualificação. A 99Food analisa e recusa cadastro incompleto.</p>
          <div className="conv-token-row">
            <a className="btn btn--sm" href="https://developer-food.99app.com/pt-BR/openapi" target="_blank" rel="noopener noreferrer">Abrir o portal da 99Food</a>
            {!done[0] && mark(1, "conta", "Já cadastrei")}
          </div>
          {note(1)}
        </Step>

        <Step {...step(2)} title="Crie o app e a loja de teste">
          <p>No portal, crie o app de teste e a loja de teste, escolha o protocolo Open Delivery e informe o endereço que recebe os avisos:</p>
          <div className="conv-token-row">
            <code>{WEBHOOK}</code>
            <CopyButton text={WEBHOOK} what="o endereço dos avisos" />
          </div>
          {!done[1] && <div>{mark(2, "teste", "Já criei")}</div>}
          {note(2)}
        </Step>

        <Step {...step(3)} title="Faça a homologação">
          <p>A 99Food pede 5 pedidos de teste, um de cada tipo (entrega da loja, entrega da 99, cancelamentos e retirada), com o número do pedido e a foto da tela. Depois de aprovado, crie o app de produção.</p>
          {!done[2] && <div>{mark(3, "homologado", "Fui aprovado")}</div>}
          {note(3)}
        </Step>

        <Step {...step(4)} title="Coloque as credenciais na Vercel">
          {credentials ? (
            <p>Credenciais configuradas no servidor.</p>
          ) : (
            <p>No projeto do Fornum na Vercel, crie as variáveis <code>FOOD99_CLIENT_ID</code> (o AppID) e <code>FOOD99_CLIENT_SECRET</code> (o segredo do app) e publique de novo. Nunca mande o segredo por mensagem.</p>
          )}
        </Step>

        <Step {...step(5)} title="Autorize e vincule a loja">
          {link ? (
            <>
              <dl className="kv-list">
                <dt>AppShopId</dt>
                <dd><code>{link.shopId}</code></dd>
                <dt>Vinculada</dt>
                <dd>{when(link.linkedAt)}{link.linkedBy ? `, por ${link.linkedBy}` : ""}</dd>
                <dt>Busca automática</dt>
                <dd>{job.on ? <span className="tag tag--ok">Ligada no Supabase, a cada 30 s</span> : <span className="tag ifood-status">Desligada: {job.why}. Com o quadro de pedidos ou a cozinha abertos, a busca continua.</span>}</dd>
              </dl>
              <label className="check">
                <input type="checkbox" checked={auto ?? link.autoAccept} disabled={busy} onChange={(e) => (setAuto(e.target.checked), void send(5, { acao: "aceite", aceite: e.target.checked }, e.target.checked ? "Aceite automático ligado." : "Aceite automático desligado."))} />
                <span>Aceite automático</span>
              </label>
              <form className="conv-token-row" noValidate onSubmit={(e) => { e.preventDefault(); void send(5, { acao: "pronto", minutos: (minutes ?? String(link.readyMin ?? "")).trim() }, "Tempo salvo."); }}>
                <label className="int-minutes">
                  Marcar como pronto automaticamente depois de
                  <input className="input num" type="number" inputMode="numeric" min={3} max={60} step={1} placeholder="não" value={minutes ?? link.readyMin ?? ""} onChange={(e) => setMinutes(e.target.value)} />
                  minutos do aceite
                </label>
                <button type="submit" className="btn btn--sm" disabled={busy}>Salvar</button>
              </form>
              <p className="muted">Vazio deixa o pronto automático desligado.</p>
              {errors.length > 0 && (
                <>
                  <div className="conv-list-head">
                    <strong>Últimos eventos com erro</strong>
                    <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send(5, { acao: "reprocessar" }, "Eventos processados de novo.")}>Reprocessar</button>
                  </div>
                  <ul className="conv-list">
                    {errors.map((e) => (
                      <li key={e.id}>
                        <span><strong>{e.type}</strong> <span className="muted">pedido {e.orderId?.slice(-6) ?? "sem número"}</span></span>
                        <span className="tag tag--alert">{e.attempts} {e.attempts === 1 ? "tentativa" : "tentativas"}</span>
                        <small className="muted num">{when(e.at)}</small>
                        <small className="field-error conv-err">{e.error}</small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {leaving ? (
                <div className="conv-token-row">
                  <span>Desvincular a loja da 99Food?</span>
                  <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void send(5, { acao: "desvincular" }, "Loja desvinculada.")}>Sim, desvincular</button>
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(false)}>Cancelar</button>
                </div>
              ) : (
                <div><button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(true)}>Desvincular</button></div>
              )}
            </>
          ) : (
            <>
              <p>Peça à 99Food (pelo portal ou pelo especialista de API) para ligar a loja ao app de produção com este AppShopId:</p>
              <div className="conv-token-row">
                <code>{shopId}</code>
                <CopyButton text={shopId} what="o AppShopId" />
              </div>
              <div><button type="button" className="btn btn--primary" disabled={busy || !credentials} onClick={() => void send(5, { acao: "vincular" }, "Loja vinculada.")}>{busy ? "Conferindo…" : "Vincular"}</button></div>
              {!credentials && <p className="muted">O botão libera depois do passo 4.</p>}
            </>
          )}
          {note(5)}
        </Step>
      </ol>
    </Card>
  );
}
