import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getCurrentStore, getDiningSettings, getMenu } from "@/lib/data";
import { cashbackOf, coverOf, getFlags, logoOf, rouletteOf } from "@/lib/data/flags";
import { rouletteResults } from "@/lib/data/roulette";
import { money } from "@/lib/money";
import { RouletteForm } from "./roulette-form";
import { ModeSwitch } from "./mode-switch";
import { HoursForm } from "./hours-form";
import { AddressForm } from "./address-form";
import { BrandForm } from "./brand-form";
import { currentSession } from "@/lib/session";
import { listMembers, recentAccess, type AccessAction } from "@/lib/team";
import { turnstileOn } from "@/lib/turnstile";
import { emailOn } from "@/lib/email";
import { onlinePayOn } from "@/lib/payments/mercadopago";
import { SettingsForm } from "./settings-form";
import { CashbackForm } from "./cashback-form";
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
  mesa_aberta: "Abriu mesa",
  comanda_fechada: "Fechou comanda",
  comanda_cancelada: "Cancelou comanda",
  fidelizacao_alterada: "Mudou a fidelização",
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

async function Recebimento() {
  await connection();
  const on = onlinePayOn(await getCurrentStore());
  const key = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? "";
  return (
    <dl className="kv-list">
      <dt>Mercado Pago</dt>
      <dd>{on ? <span className="tag tag--ok">Conectado</span> : <span className="tag tag--alert">Não conectado</span>}</dd>
      {on && <><dt>Chave pública</dt><dd>termina em {key.slice(-6)}</dd></>}
      <dt>Formas online</dt>
      <dd>{on ? "Pix e cartão de crédito, à vista" : "Nenhuma: o cliente paga na entrega ou na retirada"}</dd>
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

async function Cashback() {
  await connection();
  return <CashbackForm initial={cashbackOf(await getFlags((await getCurrentStore()).slug))} />;
}

async function Roulette() {
  await connection();
  const store = await getCurrentStore();
  const [flags, menu, r] = await Promise.all([getFlags(store.slug), getMenu(store.slug), rouletteResults(store.slug)]);
  const settings = rouletteOf(flags);
  const pct = r.spins ? Math.round((r.used / r.spins) * 100) : 0;
  return (
    <>
      <RouletteForm initial={settings} categories={menu.categories.map((c) => ({ id: c.id, name: c.name }))} onlinePay={onlinePayOn(store)} />
      <h3>Resultados dos giros dos últimos 30 dias</h3>
      <dl className="kv-list loy-results">
        <dt>Giros</dt><dd className="num">{r.spins}</dd>
        <dt>Prêmios usados</dt><dd className="num">{r.used} ({pct}%)</dd>
        <dt>Clientes novos que pediram com prêmio</dt><dd className="num">{r.newCustomers}</dd>
        <dt>Vendas com prêmio</dt><dd className="num">{money(r.salesCents)}</dd>
        <dt>Custo dos prêmios usados (estimado)</dt><dd className="num">{money(r.costCents)}</dd>
        <dt>Custo por cliente novo</dt><dd className="num">{r.newCustomers ? money(r.costPerNewCents) : "sem cliente novo ainda"}</dd>
        <dt>Gasto desta semana</dt><dd className="num">{money(r.weekCents)}{settings.weeklyCapCents > 0 ? ` de ${money(settings.weeklyCapCents)}` : ", sem teto"}</dd>
      </dl>
    </>
  );
}

async function Atendimento() {
  return <SettingsForm initial={await getDiningSettings()} />;
}

export default function ConfiguracoesPage() {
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
        <h2 id="int-t">Integrações</h2>
        <p>iFood, pixels, Tag Manager, catálogo, links e Google agora ficam na aba <Link href="/loja/integracoes">Integrações</Link>.</p>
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

      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Atendimento />
      </Suspense>

      <section className="panel settings-section" aria-labelledby="cb-t" id="cashback">
        <h2 id="cb-t">Cashback</h2>
        <p>Parte do pedido volta como saldo para o cliente usar no próximo. O saldo fica no WhatsApp dele; o extrato aparece em <Link href="/loja/clientes">Clientes</Link>.</p>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Cashback />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="rl-t" id="roleta">
        <h2 id="rl-t">Roleta de prêmios</h2>
        <p>Abre no cardápio do cliente. Todo giro ganha um prêmio, que vale no pedido feito pelo cardápio.</p>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Roulette />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="eq">
        <h2 id="eq">Equipe e níveis de acesso</h2>
        <p>Convide pelo e-mail e escolha o nível. A pessoa recebe um link para criar o acesso, com Google ou senha. Sem convite, ninguém entra.</p>
        <Suspense fallback={<p className="muted">Carregando a equipe…</p>}>
          <Team />
        </Suspense>
      </section>

      <section className="panel settings-section" aria-labelledby="leads-t">
        <h2 id="leads-t">Página de vendas do Fornum</h2>
        <p>Quem pediu o preço de lançamento no site: <Link href="/loja/configuracoes/leads">Contatos do site</Link>.</p>
      </section>

      <section className="panel settings-section" aria-labelledby="rec">
        <h2 id="rec">Recebimento de Pix e cartão</h2>
        <Suspense fallback={<p className="muted">Carregando…</p>}>
          <Recebimento />
        </Suspense>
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
