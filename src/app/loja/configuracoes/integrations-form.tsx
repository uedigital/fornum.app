"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { IconCheck, IconCopy } from "@/components/icons";
import { money } from "@/lib/money";
import type { BioLink, MarketingSettings } from "@/lib/data/flags";
import type { SourceRow } from "@/lib/data/orders";

/** Canais prontos do gerador de UTM: o lojista escolhe e só dá nome à campanha. */
const CHANNELS: { id: string; label: string; source: string; medium: string }[] = [
  { id: "ig-bio", label: "Instagram, link da bio", source: "instagram", medium: "bio" },
  { id: "ig-stories", label: "Instagram, stories", source: "instagram", medium: "stories" },
  { id: "ig-post", label: "Instagram, post ou reels", source: "instagram", medium: "social" },
  { id: "fb-post", label: "Facebook, post", source: "facebook", medium: "social" },
  { id: "wa-status", label: "WhatsApp, status", source: "whatsapp", medium: "status" },
  { id: "wa-lista", label: "WhatsApp, lista de transmissão ou grupo", source: "whatsapp", medium: "mensagem" },
  { id: "gmn", label: "Google, Perfil da Empresa (Maps)", source: "google", medium: "perfil_empresa" },
  { id: "qr-mesa", label: "QR Code na mesa ou balcão", source: "qrcode", medium: "mesa" },
  { id: "qr-caixa", label: "QR Code na caixa de pizza", source: "qrcode", medium: "caixa_pizza" },
  { id: "panfleto", label: "Panfleto ou ímã de geladeira", source: "qrcode", medium: "panfleto" },
  { id: "email", label: "E-mail", source: "email", medium: "email" },
  { id: "parceiro", label: "Parceiro ou influenciador", source: "parceiro", medium: "influenciador" },
];

const SOURCE_LABEL: Record<string, string> = { direto: "Direto (sem origem)", whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", meta: "Meta Ads", google: "Google", tiktok: "TikTok", qrcode: "QR Code", email: "E-mail", parceiro: "Parceiro" };

const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

function useCopy() {
  const [done, setDone] = useState<string | null>(null);
  const copy = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      setDone(v);
      window.setTimeout(() => setDone(null), 1800);
    } catch { /* sem permissão: o texto segue visível */ }
  };
  return { done, copy };
}

function CopyRow({ label, url, note }: { label: string; url: string; note?: string }) {
  const { done, copy } = useCopy();
  return (
    <div className="int-row">
      <span className="int-row-label">{label}</span>
      <span className="int-row-url">{url.replace(/^https?:\/\//, "")}</span>
      <button type="button" className="btn btn--sm" onClick={() => copy(url)} aria-label={`Copiar ${label}`}>
        {done === url ? <IconCheck size={14} /> : <IconCopy size={14} />}
        {done === url ? "Copiado" : "Copiar"}
      </button>
      {note && <small className="muted int-row-note">{note}</small>}
    </div>
  );
}

export function IntegrationsForm({ initial, menuUrl, bioUrl, feedUrl, sources, storeName, autoTitle, autoDescription, conversions }: {
  conversions: React.ReactNode;
  initial: MarketingSettings;
  menuUrl: string;
  bioUrl: string;
  feedUrl: string;
  sources: SourceRow[] | null;
  storeName: string;
  autoTitle: string;
  autoDescription: string;
}) {
  const [s, setS] = useState<MarketingSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const set = <K extends keyof MarketingSettings>(k: K, v: MarketingSettings[K]) => setS({ ...s, [k]: v });
  const links: BioLink[] = s.bioLinks.length < 6 ? [...s.bioLinks, { label: "", url: "" }] : s.bioLinks;
  const setLink = (i: number, k: keyof BioLink, v: string) => {
    const next = links.map((l, j) => (j === i ? { ...l, [k]: v } : l)).filter((l, j) => j < links.length - 1 || l.label || l.url);
    set("bioLinks", next.filter((l) => l.label || l.url));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/integracoes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
      const b = (await res.json().catch(() => ({}))) as { integracoes?: MarketingSettings; erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      if (b.integracoes) setS(b.integracoes);
      setMsg({ ok: "Integrações salvas. O cardápio já carrega os códigos novos." });
    } catch (err) {
      setMsg({ erro: err instanceof Error ? err.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };

  const title = s.seoTitle || autoTitle;
  const desc = s.seoDescription || autoDescription;

  return (
    <div className="int">
      <div className="int-block">
        <h3>Links da loja</h3>
        <CopyRow label="Cardápio" url={menuUrl} />
        <CopyRow label="Link da bio" url={bioUrl} note="Página com o botão de pedir, WhatsApp, Instagram, como chegar e os links abaixo. Cole na bio do Instagram e do TikTok." />
        <CopyRow label="XML do cardápio" url={feedUrl} note="Catálogo para o Meta (Facebook e Instagram), o TikTok e o Google Merchant. Preço, foto e “em falta” se atualizam sozinhos. Só entram produtos com foto." />
        <details className="int-help">
          <summary>Como subir o catálogo no Meta</summary>
          <ol>
            <li>No Gerenciador de Comércio do Meta, abra o catálogo (ou crie um do tipo Comércio eletrônico).</li>
            <li>Vá em Catálogo, Fontes de dados, Adicionar itens, Feed de dados.</li>
            <li>Escolha “Usar um URL”, cole o link do XML acima e programe a atualização diária.</li>
            <li>Moeda: Real (BRL). No mesmo catálogo, ligue o Pixel abaixo para os anúncios de catálogo.</li>
          </ol>
        </details>
      </div>

      <form className="int-block" onSubmit={save}>
        <h3>Pixels e Tag Manager</h3>
        <p className="muted">Com o código preenchido, o cardápio avisa as plataformas de cada passo do cliente: viu o produto, colocou na sacola, foi para o pagamento e concluiu o pedido (com o valor). É isso que mostra quais anúncios venderam. Os pixels só carregam para quem aceita os cookies no aviso que aparece no início do cardápio.</p>
        <div className="fin-grid fin-grid--3">
          <label className="field">
            <span>Pixel do Meta (Facebook e Instagram)</span>
            <input className="input num" inputMode="numeric" placeholder="Ex.: 123456789012345" value={s.metaPixelId} onChange={(e) => set("metaPixelId", e.target.value)} />
            <small className="muted">Gerenciador de Eventos, Fontes de dados: o ID do conjunto de dados (só números).</small>
          </label>
          <label className="field">
            <span>Pixel do TikTok</span>
            <input className="input" placeholder="Ex.: CABCDEFG1234567890" value={s.tiktokPixelId} onChange={(e) => set("tiktokPixelId", e.target.value)} />
            <small className="muted">TikTok Ads, Ferramentas, Eventos, Web: o ID do pixel.</small>
          </label>
          <label className="field">
            <span>Google Tag Manager</span>
            <input className="input" placeholder="GTM-XXXXXXX" value={s.gtmId} onChange={(e) => set("gtmId", e.target.value)} />
            <small className="muted">Para Google Ads e GA4. Eventos enviados: view_item, add_to_cart, begin_checkout e purchase (com valor em BRL).</small>
          </label>
        </div>

        <details className="int-help">
          <summary>Códigos de teste do envio pelo servidor (opcional)</summary>
          <p className="muted">Para conferir no Meta (Eventos de teste) e no TikTok (Test events) se as compras estão chegando. Apague depois do teste: com o código, a compra aparece só na tela de teste e não conta nos anúncios.</p>
          <div className="fin-grid">
            <label className="field"><span>Código de teste do Meta</span><input className="input" placeholder="TEST12345" value={s.metaTestCode} onChange={(e) => set("metaTestCode", e.target.value)} /></label>
            <label className="field"><span>Código de teste do TikTok</span><input className="input" placeholder="TEST12345" value={s.tiktokTestCode} onChange={(e) => set("tiktokTestCode", e.target.value)} /></label>
          </div>
        </details>

        <h3>Link da bio</h3>
        <div className="fin-grid">
          <label className="field">
            <span>Instagram da loja</span>
            <span className="input-at"><span aria-hidden="true">@</span><input className="input" placeholder="hugospizza" value={s.instagram} onChange={(e) => set("instagram", e.target.value)} /></span>
          </label>
        </div>
        <p className="muted">Links extras (até 6), além de Fazer pedido, WhatsApp, Instagram e Como chegar, que já aparecem sozinhos.</p>
        <div className="int-links">
          {links.map((l, i) => (
            <div className="int-link" key={i}>
              <label className="field"><span>Nome do botão</span><input className="input" placeholder="Ex.: Promoção de terça" value={l.label} onChange={(e) => setLink(i, "label", e.target.value)} /></label>
              <label className="field"><span>Endereço</span><input className="input" placeholder="https://" value={l.url} onChange={(e) => setLink(i, "url", e.target.value)} /></label>
            </div>
          ))}
        </div>

        <h3>Google e buscas por IA (SEO, GEO e AEO)</h3>
        <p className="muted">O Fornum já publica no cardápio os dados que o Google e as IAs (ChatGPT, Gemini, Perplexity) leem: nome, endereço, telefone, horário, formas de pagamento, entrega e o cardápio com preços, além de perguntas e respostas visíveis no fim do cardápio. Aqui você muda só o título e a descrição que aparecem no Google. Deixe em branco para usar o texto automático.</p>
        <div className="fin-grid">
          <label className="field">
            <span>Título no Google</span>
            <input className="input" maxLength={70} placeholder={autoTitle} value={s.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
            <small className={title.length > 60 ? "field-error" : "muted"}>{title.length} de 60 caracteres. Comece pelo que a pessoa procura: pizza, delivery, bairro.</small>
          </label>
          <label className="field">
            <span>Descrição no Google</span>
            <textarea className="input" rows={3} maxLength={170} placeholder={autoDescription} value={s.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} />
            <small className={desc.length > 155 ? "field-error" : "muted"}>{desc.length} de 155 caracteres.</small>
          </label>
        </div>
        <div className="serp" aria-label="Como aparece no Google">
          <span className="serp-url">{menuUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
          <span className="serp-title">{title}</span>
          <span className="serp-desc">{desc}</span>
        </div>

        {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
        {msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}
        <div><button className="btn btn--primary" disabled={busy}>{busy ? "Salvando…" : "Salvar integrações"}</button></div>
      </form>

      {conversions}
      <UtmBuilder menuUrl={menuUrl} storeName={storeName} />
      <Sources rows={sources} />
    </div>
  );
}

function UtmBuilder({ menuUrl, storeName }: { menuUrl: string; storeName: string }) {
  const [ch, setCh] = useState(CHANNELS[0].id);
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const { done, copy } = useCopy();
  const c = CHANNELS.find((x) => x.id === ch)!;
  const url = useMemo(() => {
    const u = new URL(menuUrl);
    u.searchParams.set("utm_source", c.source);
    u.searchParams.set("utm_medium", c.medium);
    if (slugify(campaign)) u.searchParams.set("utm_campaign", slugify(campaign));
    if (slugify(content)) u.searchParams.set("utm_content", slugify(content));
    return u.toString();
  }, [menuUrl, c, campaign, content]);
  useEffect(() => {
    QRCode.toDataURL(url, { width: 500, margin: 2, errorCorrectionLevel: "M", color: { dark: "#1f1a17", light: "#ffffff" } }).then(setQr).catch(() => setQr(null));
  }, [url]);
  return (
    <div className="int-block">
      <h3>Gerador de link com UTM</h3>
      <p className="muted">Para tudo que não é anúncio: bio, stories, status, grupo, QR Code, panfleto. Cada pedido feito pelo link sai com a origem, e o resumo abaixo mostra quanto cada canal vendeu. Anúncios do Meta, do TikTok e do Google já são reconhecidos sozinhos.</p>
      <div className="fin-grid fin-grid--3">
        <label className="field">
          <span>Onde o link vai ser divulgado</span>
          <select className="input" value={ch} onChange={(e) => setCh(e.target.value)}>
            {CHANNELS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Nome da campanha</span>
          <input className="input" placeholder="Ex.: Terça em dobro" value={campaign} onChange={(e) => setCampaign(e.target.value)} />
        </label>
        <label className="field">
          <span>Detalhe (opcional)</span>
          <input className="input" placeholder="Ex.: arte 2, panfleto do bairro" value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
      </div>
      <div className="int-utm">
        <span className="int-row-url">{url.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="btn btn--sm btn--primary" onClick={() => copy(url)}>
          {done === url ? <IconCheck size={14} /> : <IconCopy size={14} />}
          {done === url ? "Copiado" : "Copiar link"}
        </button>
        {qr && <a className="btn btn--sm" href={qr} download={`qrcode-${slugify(storeName)}-${c.source}-${slugify(campaign) || "link"}.png`}>Baixar QR Code</a>}
      </div>
    </div>
  );
}

function Sources({ rows }: { rows: SourceRow[] | null }) {
  const total = rows?.reduce((t, r) => t + r.totalCents, 0) ?? 0;
  return (
    <div className="int-block">
      <h3>De onde vieram os pedidos (últimos 30 dias)</h3>
      {!rows ? (
        <p className="muted">Sem banco de dados ligado: o resumo aparece quando houver pedidos reais.</p>
      ) : rows.length === 0 ? (
        <p className="muted">Ainda não há pedidos pelo cardápio nos últimos 30 dias.</p>
      ) : (
        <ul className="int-sources">
          {rows.map((r, i) => (
            <li key={i}>
              <span>
                <strong>{SOURCE_LABEL[r.source] ?? r.source}</strong>
                <small className="muted">{r.medium}{r.campaign ? `, ${r.campaign}` : ""}</small>
              </span>
              <span className="num">{r.orders} {r.orders === 1 ? "pedido" : "pedidos"}</span>
              <span className="num">{money(r.totalCents)}{total ? ` (${Math.round((r.totalCents / total) * 100)}%)` : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
