"use client";

import { money } from "@/lib/money";
import { longDay, MARKETING_CENTS, renewText, SERVICE_CENTS, SERVICE_FREE_PER_MONTH } from "@/lib/whatsapp/types";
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

export function WhatsAppPanel({ enabled, simulate, appId, configId, account, notices }: {
  enabled: boolean;
  simulate: boolean;
  appId: string;
  configId: string;
  account: WaAccount | null;
  notices: NoticeView[];
}) {
  const router = useRouter();
  const connected = !!account && account.status !== "desconectado";
  const expiry = connected ? account.connection : "ok";
  const sdk = useFacebookSdk(appId, enabled && (!connected || expiry !== "ok") && !simulate);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [leaving, setLeaving] = useState(false);
  const [toggled, setToggled] = useState<Partial<Record<NoticeKind, boolean>>>({});
  // o código e os ids chegam por caminhos separados, em qualquer ordem
  const flow = useRef<{ code?: string; wabaId?: string; phoneNumberId?: string | null }>({});

  const send = async (body: object, ok: string) => {
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para concluir.");
      setMsg({ ok });
      setLeaving(false);
    } catch (e) {
      setToggled({});
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para concluir." });
    } finally {
      setBusy(false);
      router.refresh();
    }
  };

  const finish = () => {
    const f = flow.current;
    if (!f.code || !f.wabaId) return;
    flow.current = {};
    void send({ acao: "conectar", ...f }, connected ? "WhatsApp reconectado." : "WhatsApp conectado.");
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(event.origin)) return;
      let data: { type?: string; event?: string; data?: { waba_id?: string; phone_number_id?: string; error_message?: string } };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event?.startsWith("FINISH") && data.data?.waba_id) {
        flow.current = { ...flow.current, wabaId: data.data.waba_id, phoneNumberId: data.data.phone_number_id ?? null };
        finishRef.current();
      } else if (data.event === "CANCEL" || data.event === "ERROR") {
        flow.current = {};
        setBusy(false);
        setMsg({ erro: data.data?.error_message ? `A Meta informou um erro: ${data.data.error_message}` : "Conexão cancelada antes do fim." });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const connect = () => {
    setMsg({});
    flow.current = {};
    if (simulate) {
      // só fora de produção: faz de conta a janela da Meta
      flow.current.code = "codigo-de-teste";
      window.dispatchEvent(new MessageEvent("message", {
        origin: "https://www.facebook.com",
        data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", data: { waba_id: "100000000000001" } }),
      }));
      return;
    }
    window.FB?.login(
      (r) => {
        const code = r.authResponse?.code;
        if (!code) return setMsg({ erro: "Conexão cancelada antes do fim." });
        flow.current.code = code;
        finishRef.current();
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  };

  const feedback = (
    <>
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
          {feedback}
        </>
      ) : (
        <>
          {expiry !== "ok" && (
            <div className="notice notice--alert wa-renew" role="alert">
              <span>
                {expiry === "vencendo" ? <strong>{renewText(account.expiresAt!)}</strong> : (
                  <><strong>A conexão do WhatsApp venceu.</strong> Os avisos do pedido e o atendente estão parados. Reconecte para voltar a enviar. As conversas continuam aqui.</>
                )}
              </span>
              <button type="button" className="btn btn--sm btn--primary" disabled={busy || (!simulate && !sdk)} onClick={connect}>{busy ? "Reconectando…" : "Reconectar"}</button>
            </div>
          )}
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
          {feedback}
        </>
      )}
    </Card>
  );
}
