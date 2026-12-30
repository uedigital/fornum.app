import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCurrentStore, getDiningSettings } from "@/lib/data";
import { coverOf, getFlags, logoOf, marketingOf } from "@/lib/data/flags";
import { headers } from "next/headers";
import { ordersBySource } from "@/lib/data/orders";
import { autoDescription, autoTitle } from "@/lib/seo";
import { bioUrl, menuUrl, storeBase } from "@/lib/store-url";
import { IntegrationsForm } from "./integrations-form";
import { ConversionsPanel } from "./conversions-panel";
import { IfoodPanel } from "./ifood-panel";
import { ifoodOn } from "@/lib/ifood/client";
import { ensureIfoodJob } from "@/lib/ifood/events";
import { getIfoodLink, ifoodErrors, ifoodStatus } from "@/lib/ifood/stores";
import { ensureRetryJob, recentConversions, TOKEN_KEY } from "@/lib/data/conversions";
import { getSecret, secretsPlace } from "@/lib/data/secrets";
import { ModeSwitch } from "./mode-switch";
import { HoursForm } from "./hours-form";
import { AddressForm } from "./address-form";
import { BrandForm } from "./brand-form";
import { currentSession } from "@/lib/session";
import { listMembers, recentAccess, type AccessAction } from "@/lib/team";
import { turnstileOn } from "@/lib/turnstile";
import { emailOn } from "@/lib/email";
import { SettingsForm } from "./settings-form";
import { TeamPanel } from "./team-panel";

export const metadata: Metadata = { title: "Configurações" };

const ACTION_LABEL: Record<AccessAction, string> = {
  login: "Entrou com senha",
  login_google: "Entrou com Google",
  login_falhou: "Senha errada",
  login_bloqueado: "Bloqueado por tentativas",
  sem_acesso: "Tentou entrar sem acesso",
  saiu: "Saiu",
  "2etapas_ativada": "Ativou as 2 etapas",
  "2etapas_ok": "Passou pela 2ª etapa",
  "2etapas_falhou": "Errou o código da 2ª etapa",
  senha_esqueci: "Pediu troca de senha",
  senha_trocada: "Trocou a senha",
  convite_criado: "Convidou",
  convite_aceito: "Aceitou o convite",
  convite_cancelado: "Cancelou convite",
  nivel_alterado: "Mudou nível",
  modo_alterado: "Mudou o modo de operação",
  acesso_removido: "Tirou acesso",
};
const ALERT: AccessAction[] = ["login_falhou", "login_bloqueado", "sem_acesso", "2etapas_falhou"];

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const device = (ua: string | null) => (!ua ? "" : /iphone|ipad/i.test(ua) ? "iPhone/iPad" : /android/i.test(ua) ? "Android" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "Outro");

async function Team() {
  await connection();
  const [s, store] = await Promise.all([currentSession(), getCurrentStore()]);
  const members = await listMembers(store.slug);
  return <TeamPanel members={members} meId={s?.user.id ?? null} storeName={store.name} />;
}

async function Access() {
  await connection();
  const store = await getCurrentStore();
  const rows = await recentAccess(store.slug);
  if (rows.length === 0) return <p className="muted">Nenhum acesso registrado ainda.</p>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>De onde</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="num">{when(r.at)}</td>
              <td>{r.email ?? "Sem e-mail"}</td>
              <td>
                <span className={ALERT.includes(r.action) ? "tag tag--alert" : undefined}>{ACTION_LABEL[r.action] ?? r.action}</span>
                {r.detail && <small className="cell-sub">{r.detail}</small>}
              </td>
              <td>
                {device(r.userAgent)}
                {r.ip && <small className="cell-sub">IP {r.ip}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Recebimento() {
  const key = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? "";
  const on = key !== "" && !!process.env.MP_ACCESS_TOKEN;
  return (
    <dl className="kv-list">
      <dt>Mercado Pago</dt>
      <dd>{on ? <span className="tag tag--ok">Conectado</span> : <span className="tag tag--alert">Não conectado</span>}</dd>
      {on && <><dt>Chave pública</dt><dd>termina em {key.slice(-6)}</dd></>}
      <dt>Formas online</dt>
      <dd>Pix e cartão de crédito, à vista</dd>
      <dt>Trocar a conta</dt>
      <dd>As chaves ficam guardadas na Vercel (Environment Variables), fora do Fornum. Só o Administrador da conta da Vercel troca.</dd>
    </dl>
  );
}

function Protecao() {
  return (
    <dl className="kv-list">
      <dt>2 etapas</dt><dd>Obrigatória para Administrador (app autenticador)</dd>
      <dt>Senha</dt><dd>Mínimo de 10 caracteres, letras e números; recusa senhas que já vazaram</dd>
      <dt>Tentativas erradas</dt><dd>5 seguidas no mesmo e-mail travam a entrada por 15 minutos</dd>
      <dt>Bloqueio de robôs</dt>
      <dd>{turnstileOn() ? <span className="tag tag--ok">Ligado</span> : <span className="tag tag--alert">Desligado: falta configurar o Cloudflare Turnstile</span>}</dd>
      <dt>E-mail do convite</dt>
      <dd>{emailOn() ? <span className="tag tag--ok">Ligado</span> : <span className="tag tag--alert">Desligado: falta configurar a Resend</span>}</dd>
      <dt>Entrar com Google</dt><dd>Só para quem foi convidado com aquele e-mail</dd>
    </dl>
  );
}

async function Brand() {
  await connection();
  const store = await getCurrentStore();
  const flags = await getFlags(store.slug);
  return <BrandForm store={store.slug} cover={coverOf(store.slug, flags)} logo={logoOf(store.slug, flags)} />;
}

async function Integrations() {
  await connection();
  const store = await getCurrentStore();
  const [flags, sources, h] = await Promise.all([getFlags(store.slug), ordersBySource(store.slug, 30), headers()]);
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const city = flags.address?.city ?? store.city;
  const mk = marketingOf(flags);
  const [meta, tiktok, rows, retry, place] = await Promise.all([
    getSecret(store.slug, TOKEN_KEY.meta).then(Boolean, () => false),
    getSecret(store.slug, TOKEN_KEY.tiktok).then(Boolean, () => false),
    recentConversions(store.slug),
    ensureRetryJob(),
    secretsPlace(),
  ]);
  return (
    <IntegrationsForm
      conversions={<ConversionsPanel meta={meta} tiktok={tiktok} metaPixel={!!mk.metaPixelId} tiktokPixel={!!mk.tiktokPixelId} rows={rows} retry={retry} place={place} />}
      initial={mk}
      menuUrl={menuUrl(store.slug, origin)}
      bioUrl={bioUrl(store.slug, origin)}
      feedUrl={`${storeBase(store.slug, origin)}/feed/${store.slug}/catalogo.xml`}
      sources={sources}
      storeName={store.name}
      autoTitle={autoTitle(store.name, city)}
      autoDescription={autoDescription(store.name, city, flags.address)}
    />
  );
}

async function Ifood() {
  await connection();
  const store = await getCurrentStore();
  const link = await getIfoodLink(store.slug);
  const [status, errors, job] = await Promise.all([link ? ifoodStatus(link.merchantId) : null, ifoodErrors(store.slug), ensureIfoodJob()]);
  return <IfoodPanel credentials={ifoodOn()} link={link} status={status} errors={errors} job={job} />;
}

async function StoreData() {
  await connection();
  const { address, origin } = await getFlags((await getCurrentStore()).slug);
  return <AddressForm initial={address} located={origin?.formatted ?? null} />;
}

async function Hours() {
  await connection();
  const { hours, scheduling } = await getFlags((await getCurrentStore()).slug);
  return <HoursForm hours={hours} scheduling={scheduling} />;
}

async function Mode() {
  await connection();
  const store = await getCurrentStore();
  const { demo } = await getFlags(store.slug);
  return <ModeSwitch demo={demo} />;
}

export default async function ConfiguracoesPage() {
  const settings = await getDiningSettings();
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Configurações</h1>
          <p>Só o Administrador vê esta tela: atendimento, equipe, recebimento e segurança.</p>
        </div>
      </div>
      <section className="panel settings-section" aria-labelledby="dados-t" id="dados">
        <h2 id="dados-t">Dados da loja</h2>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <StoreData />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="marca-t" id="marca">
        <h2 id="marca-t">Capa e logo do cardápio</h2>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Brand />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="int-t" id="integracoes">
        <h2 id="int-t">Integrações do cardápio</h2>
        <p>Catálogo em XML, pixels do Meta e do TikTok, Tag Manager, link da bio, links com UTM e o que aparece no Google.</p>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Integrations />
        </Suspense>
        <Suspense fallback={<p className="muted">Carregando o iFood…</p>}>
          <Ifood />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="horario">
        <h2 id="horario">Horário de funcionamento</h2>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Hours />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="modo">
        <h2 id="modo">Modo de operação</h2>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Mode />
        </Suspense>
      </section>

      <SettingsForm initial={settings} />

      <section className="panel settings-section" aria-labelledby="eq">
        <h2 id="eq">Equipe e níveis de acesso</h2>
        <p>Convide pelo e-mail e escolha o nível. A pessoa recebe um link para criar o acesso, com Google ou senha. Sem convite, ninguém entra.</p>
        <Suspense fallback={<p className="muted">Carregando a equipe…</p>}>
          <Team />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="rec">
        <h2 id="rec">Recebimento de Pix e cartão</h2>
        <Recebimento />
      </section>

      <section className="panel settings-section" aria-labelledby="seg">
        <h2 id="seg">Proteção contra invasão</h2>
        <Protecao />
      </section>

      <section className="panel settings-section" aria-labelledby="acs">
        <h2 id="acs">Registro de acessos</h2>
        <p>Os 100 acessos mais recentes. Em vermelho, tentativas que deram errado.</p>
        <Suspense fallback={<p className="muted">Carregando os acessos…</p>}>
          <Access />
        </Suspense>
      </section>
    </main>
  );
}
