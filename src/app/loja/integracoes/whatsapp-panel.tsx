"use client";

import { money } from "@/lib/money";
import { longDay, MARKETING_CENTS, renewText, SERVICE_CENTS, SERVICE_FREE_PER_MONTH, type WaChoice } from "@/lib/whatsapp/types";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { WaAccount } from "@/lib/whatsapp/account";
import type { NoticeKind } from "@/lib/whatsapp/templates";
import { Card } from "./card";

export interface NoticeView { kind: NoticeKind; label: string; example: string; status: string | null; reason: string | null; marketing: boolean; on: boolean }

interface FacebookSdk {
  init: (o: object) => void;
  login: (cb: (r: { authResponse?: { code?: string } | null }) => void, o: object) => void;
}
declare global {
  interface Window { FB?: FacebookSdk; fbAsyncInit?: () => void }
}

const TEMPLATE_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: "Aprovado", cls: "tag--ok" },
  PENDING: { label: "Em análise na Meta", cls: "tag--muted" },
  REJECTED: { label: "Recusado", cls: "tag--alert" },
  PAUSED: { label: "Pausado pela Meta", cls: "tag--alert" },
  DISABLED: { label: "Desativado pela Meta", cls: "tag--alert" },
};
/** Quanto esperar o evento da Meta depois do código. Quem já autorizou o app recebe só o código. */
const EVENT_WAIT_MS = 4000;
const CANCELLED = "Conexão cancelada antes do fim.";
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** SDK do Facebook, carregado só nesta tela e só para conectar. */
function useFacebookSdk(appId: string, needed: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!needed) return;
    const init = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v25.0" });
      setReady(true);
    };
    if (window.FB) return init();
    window.fbAsyncInit = init;
    if (document.getElementById("facebook-jssdk")) return;
    const s = document.createElement("script");
    s.id = "facebook-jssdk";
    s.src = "https://connect.facebook.net/pt_BR/sdk.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    document.body.appendChild(s);
  }, [appId, needed]);
  return ready;
}

export function WhatsAppPanel({ enabled, simulate, testAvailable, appId, configId, account, notices }: {
  enabled: boolean;
  simulate: boolean;
  /** as três variáveis do número de teste existem no servidor (tela só do Administrador) */
  testAvailable: boolean;
  appId: string;
  configId: string;
  account: WaAccount | null;
  notices: NoticeView[];
}) {
  const router = useRouter();
  const connected = !!account && account.status !== "desconectado";
  const expiry = connected ? account.connection : "ok";
  const isTest = connected && account.test;
  const sdk = useFacebookSdk(appId, enabled && (!connected || (expiry !== "ok" && !isTest)) && !simulate);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [leaving, setLeaving] = useState(false);
  const [toggled, setToggled] = useState<Partial<Record<NoticeKind, boolean>>>({});
  // etapa da conexão: janela da Meta aberta, ou falando com o servidor
  const [step, setStep] = useState<"janela" | "enviando" | null>(null);
  const [choices, setChoices] = useState<WaChoice[] | null>(null);
  const [picked, setPicked] = useState("");
  const [fromConnect, setFromConnect] = useState(false);
  // o código e os ids chegam por caminhos separados, em qualquer ordem; done: já enviado ou cancelado
  const flow = useRef<{ code?: string; wabaId?: string; phoneNumberId?: string | null; timer?: number; done?: boolean }>({});
  const connectedMsg = connected ? "WhatsApp reconectado." : "WhatsApp conectado.";

  const send = async (body: object, ok: string, connecting = false) => {
    setBusy(true);
    setMsg({});
    setFromConnect(connecting);
    try {
      const res = await fetch("/api/configuracoes/whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string; escolher?: WaChoice[] };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para concluir.");
      if (b.escolher) {
        setChoices(b.escolher);
        setPicked("");
        return;
      }
      setChoices(null);
      setMsg({ ok });
      setLeaving(false);
    } catch (e) {
      setToggled({});
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para concluir." });
    } finally {
      setBusy(false);
      if (connecting) setStep(null);
      router.refresh();
    }
  };

  /** Envia o que chegou. Sem o wabaId (evento ausente), o servidor descobre a conta. */
  const finish = () => {
    const { code, wabaId, phoneNumberId, timer, done } = flow.current;
    if (!code || done) return;
    window.clearTimeout(timer);
    flow.current = { done: true };
    setStep("enviando");
    void send({ acao: "conectar", code, wabaId, phoneNumberId, pageUrl: window.location.href }, connectedMsg, true);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  const abort = (erro: string) => {
    window.clearTimeout(flow.current.timer);
    flow.current = { done: true };
    setStep(null);
    setBusy(false);
    setFromConnect(true);
    setMsg({ erro });
  };
  const abortRef = useRef(abort);
  useEffect(() => {
    abortRef.current = abort;
  });

  const gotCode = (code: string) => {
    if (flow.current.done) return;
    flow.current.code = code;
    if (flow.current.wabaId) return finishRef.current();
    setBusy(true);
    setStep("enviando");
    flow.current.timer = window.setTimeout(() => finishRef.current(), EVENT_WAIT_MS);
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(event.origin)) return;
      let data: { type?: string; event?: string; data?: { waba_id?: string; phone_number_id?: string; error_message?: string } };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP" || flow.current.done) return;
      if (data.event?.startsWith("FINISH") && data.data?.waba_id) {
        flow.current = { ...flow.current, wabaId: data.data.waba_id, phoneNumberId: data.data.phone_number_id ?? null };
        finishRef.current();
      } else if (data.event === "CANCEL" || data.event === "ERROR") {
        abortRef.current(data.data?.error_message ? `A Meta informou um erro: ${data.data.error_message}` : CANCELLED);
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(flow.current.timer);
    };
  }, []);

  const connect = () => {
    setMsg({});
    setChoices(null);
    setFromConnect(true);
    window.clearTimeout(flow.current.timer);
    flow.current = {};
    setStep("janela");
    if (simulate) {
      // só fora de produção: faz de conta a janela da Meta
      const mode = (window as { __waSimula?: "sem-evento" | "cancelar" | "erro" }).__waSimula;
      if (mode !== "sem-evento") {
        const data = mode === "cancelar" ? { event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }
          : mode === "erro" ? { event: "ERROR", data: { error_message: "erro de teste" } }
          : { event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", data: { waba_id: "100000000000001" } };
        window.dispatchEvent(new MessageEvent("message", { origin: "https://www.facebook.com", data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", ...data }) }));
      }
      gotCode("codigo-de-teste");
      return;
    }
    if (!window.FB) return abort("A janela da Meta não carregou. Recarregue a página e tente de novo.");
    window.FB.login(
      (r) => {
        const code = r.authResponse?.code;
        if (code) gotCode(code);
        else if (!flow.current.done) abort(CANCELLED);
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  };

  const choose = () => {
    const c = choices?.find((x) => x.phoneNumberId === picked);
    if (!c) return;
    setStep("enviando");
    void send({ acao: "escolher", wabaId: c.wabaId, phoneNumberId: c.phoneNumberId }, connectedMsg, true);
  };
  const dropChoices = () => {
    setChoices(null);
    void send({ acao: "cancelar_escolha" }, "Conexão cancelada.", true);
  };

  const [cell, setCell] = useState("");
  const testButton = (
    <button type="button" className="btn" disabled={busy} onClick={() => void send({ acao: "conectar_teste" }, "Número de teste conectado.", true)}>Conectar número de teste da Meta</button>
  );

  const feedback = (
    <>
      {step && <p className="muted" role="status">{step === "janela" ? "Aguardando a janela da Meta…" : "Conectando ao WhatsApp…"}</p>}
      {choices && (
        <fieldset className="wa-choices" disabled={busy}>
          <legend>Qual número é o da loja?</legend>
          {choices.map((c) => (
            <label key={c.phoneNumberId} className="wa-choice">
              <input type="radio" name="wa-numero" value={c.phoneNumberId} checked={picked === c.phoneNumberId} onChange={() => setPicked(c.phoneNumberId)} />
              <span><strong>{c.phone || "Sem número"}</strong><small className="muted">{c.name || "Sem nome"}</small></span>
            </label>
          ))}
          <div className="conv-token-row">
            <button type="button" className="btn btn--sm btn--primary" disabled={!picked} onClick={choose}>Conectar este número</button>
            <button type="button" className="btn btn--sm btn--ghost" onClick={dropChoices}>Cancelar</button>
          </div>
        </fieldset>
      )}
      {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      {msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}
    </>
  );

  return (
    <Card title="WhatsApp da loja" brands={["whatsapp"]} state={expiry === "vencida" ? "vencida" : connected && account.status !== "erro" ? "ok" : "falta"}>
      <p className="muted">Ligue o número da loja pela API oficial da Meta. O WhatsApp Business continua funcionando no celular, e no Fornum você responde as conversas, avisa o andamento do pedido e faz campanhas.</p>
      {!enabled ? (
        <p className="notice">A integração com o WhatsApp ainda não está ligada no servidor do Fornum. Quando o app da Meta for configurado, o botão de conectar aparece aqui.</p>
      ) : !connected ? (
        <>
          {account?.error && <p className="notice notice--alert">{account.error}</p>}
          <p>Tenha o celular da loja à mão, com o WhatsApp Business atualizado. A janela da Meta pede para ligar o app que você já usa.</p>
          <div><button type="button" className="btn btn--primary" disabled={busy || (!simulate && !sdk)} onClick={connect}>{busy ? "Conectando…" : "Conectar o WhatsApp da loja"}</button></div>
          {testAvailable && <div>{testButton}</div>}
          {feedback}
        </>
      ) : (
        <>
          {isTest && <div><span className="tag tag--muted">Número de teste da Meta</span></div>}
          {isTest && (expiry !== "ok" || !testAvailable) && (
            <div className="notice notice--alert wa-renew" role="alert">
              <span>O token de teste não está valendo. Gere outro na Meta, troque na Vercel, publique de novo e conecte o número de teste.</span>
              {testAvailable && testButton}
            </div>
          )}
          {expiry !== "ok" && !isTest && (
            <div className="notice notice--alert wa-renew" role="alert">
              <span>
                {expiry === "vencendo" ? <strong>{renewText(account.expiresAt!)}</strong> : (
                  <><strong>A conexão do WhatsApp venceu.</strong> Os avisos do pedido e o atendente estão parados. Reconecte para voltar a enviar. As conversas continuam aqui.</>
                )}
              </span>
              <button type="button" className="btn btn--sm btn--primary" disabled={busy || (!simulate && !sdk)} onClick={connect}>{busy ? "Reconectando…" : "Reconectar"}</button>
            </div>
          )}
          {fromConnect && feedback}
          <dl className="kv-list">
            <dt>Número</dt>
            <dd>{account.phone || "Sem número"}</dd>
            <dt>Nome no WhatsApp</dt>
            <dd>{account.name || "Sem nome"}</dd>
            <dt>Estado</dt>
            <dd>
              <span className={`tag ${expiry === "vencida" || account.status === "erro" ? "tag--alert" : account.status === "sincronizando" ? "tag--muted" : "tag--ok"}`}>
                {expiry === "vencida" ? "Conexão vencida" : account.status === "erro" ? "Com erro" : account.status === "sincronizando" ? `Sincronizando (${account.historyProgress}%)` : "Conectado"}
              </span>
              {account.historyDeclined && <><br /><small className="muted">O histórico de conversas não foi compartilhado no celular. As conversas novas aparecem normalmente.</small></>}
            </dd>
            {account.expiresAt && expiry !== "vencida" && (
              <>
                <dt>Validade</dt>
                <dd>Conexão válida até {longDay(account.expiresAt)}</dd>
              </>
            )}
            <dt>Conectado em</dt>
            <dd>{when(account.connectedAt)}{account.connectedBy ? `, por ${account.connectedBy}` : ""}</dd>
          </dl>
          {account.error && (
            <div className="notice notice--alert">
              <span>{account.error}</span>
              {account.status === "erro" && <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send({ acao: "sincronizar" }, "Pedido de sincronização reenviado.")}>Sincronizar de novo</button>}
            </div>
          )}

          {isTest && (
            <form className="conv-token-row" onSubmit={(e) => { e.preventDefault(); void send({ acao: "teste_hello", celular: cell }, "hello_world enviado. Veja no celular e em Conversas."); }}>
              <label className="sr-only" htmlFor="wa-teste-celular">Celular que vai receber o teste</label>
              <input id="wa-teste-celular" className="input" inputMode="tel" autoComplete="off" placeholder="Celular com DDD" value={cell} onChange={(e) => setCell(e.target.value)} />
              <button type="submit" className="btn btn--sm" disabled={busy || !cell.trim()}>Enviar hello_world</button>
            </form>
          )}

          <div className="conv-list-head">
            <strong>Avisos do pedido</strong>
            <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void send({ acao: "modelos" }, "Modelos conferidos na Meta.")}>Atualizar aprovação</button>
          </div>
          <p className="muted">Saem sozinhos nos pedidos do cardápio e do telefone, quando a Meta aprova o modelo. Pedidos do iFood e de balcão não recebem.</p>
          <ul className="wa-notices">
            {notices.map((n) => {
              const st = n.status ? TEMPLATE_STATUS[n.status] ?? { label: n.status, cls: "tag--muted" } : { label: "Não criado", cls: "tag--muted" };
              return (
                <li key={n.kind}>
                  <label className="check">
                    <input type="checkbox" checked={toggled[n.kind] ?? n.on} disabled={busy} onChange={(e) => {
                      setToggled((t) => ({ ...t, [n.kind]: e.target.checked }));
                      void send({ acao: "aviso", aviso: n.kind, ligado: e.target.checked }, e.target.checked ? `Aviso “${n.label}” ligado.` : `Aviso “${n.label}” desligado.`);
                    }} />
                    <span>{n.label}</span>
                  </label>
                  <span className={`tag ${st.cls}`}>{st.label}</span>
                  <small className="muted">{n.example}</small>
                  {n.marketing && <small className="field-error">A Meta classificou este modelo como marketing: cada envio custa mais caro.</small>}
                  {n.reason && <small className="field-error">Motivo da Meta: {n.reason}</small>}
                </li>
              );
            })}
          </ul>
          <p className="notice">
            A Meta cobra da loja por mensagem entregue: aviso cerca de {money(SERVICE_CENTS)} e campanha cerca de {money(MARKETING_CENTS)}. Respostas na conversa (suas e do atendente) têm {SERVICE_FREE_PER_MONTH.toLocaleString("pt-BR")} grátis por mês e depois cerca de {money(SERVICE_CENTS)} cada.
            Valores estimados. Cadastre a forma de pagamento no Gerenciador do WhatsApp, senão os envios param.
          </p>
          <div className="conv-token-row">
            <Link className="btn btn--sm" href="/loja/clientes/campanhas">Ir para Campanhas</Link>
            {leaving ? (
              <>
                <span>Desconectar o WhatsApp do Fornum?</span>
                <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={() => void send({ acao: "desconectar" }, "WhatsApp desconectado. No celular, confira também em Configurações, Conta, Plataforma do Business.")}>Sim, desconectar</button>
                <button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(false)}>Cancelar</button>
              </>
            ) : (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setLeaving(true)}>Desconectar</button>
            )}
          </div>
          {!fromConnect && feedback}
        </>
      )}
    </Card>
  );
}
