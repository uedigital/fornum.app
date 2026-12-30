"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { money } from "@/lib/money";
import type { BioLink, MarketingSettings } from "@/lib/data/flags";
import type { SourceRow } from "@/lib/data/orders";
import { Card, CopyButton } from "./card";
import { ConversionsPanel, type ConversionsData } from "./conversions-panel";

/** Canais prontos do gerador de UTM: o lojista escolhe e só dá nome à campanha. */
const CHANNELS: { id: string; label: string; source: string; medium: string }[] = [
  { id: "ig-bio", label: "Instagram, link da bio", source: "instagram", medium: "bio" },
  { id: "ig-stories", label: "Instagram, stories", source: "instagram", medium: "stories" },
  { id: "ig-post", label: "Instagram, post ou reels", source: "instagram", medium: "social" },
  { id: "fb-post", label: "Facebook, post", source: "facebook", medium: "social" },
  { id: "wa-status", label: "WhatsApp, status", source: "whatsapp", medium: "status" },
  { id: "wa-lista", label: "WhatsApp, lista de transmissão ou grupo", source: "whatsapp", medium: "mensagem" },
  { id: "gmn", label: "Google, Perfil da Empresa (Maps)", source: "google", medium: "perfil_empresa" },
  { id: "qr-mesa", label: "QR Code na mesa", source: "qrcode", medium: "mesa" },
  { id: "qr-balcao", label: "QR Code no balcão", source: "qrcode", medium: "balcao" },
  { id: "qr-caixa", label: "QR Code na caixa de pizza", source: "qrcode", medium: "caixa_pizza" },
  { id: "panfleto", label: "Panfleto ou ímã de geladeira", source: "qrcode", medium: "panfleto" },
  { id: "email", label: "E-mail", source: "email", medium: "email" },
  { id: "parceiro", label: "Parceiro ou influenciador", source: "parceiro", medium: "influenciador" },
];

const SOURCE_LABEL: Record<string, string> = { direto: "Direto (sem origem)", whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", meta: "Meta Ads", google: "Google", tiktok: "TikTok", qrcode: "QR Code", email: "E-mail", parceiro: "Parceiro" };

const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

function CopyRow({ label, url, note }: { label: string; url: string; note?: string }) {
  return (
    <div className="int-row">
      <span className="int-row-label">{label}</span>
      <span className="int-row-url">{url.replace(/^https?:\/\//, "")}</span>
      <CopyButton text={url} what={label} />
      {note && <small className="muted int-row-note">{note}</small>}
    </div>
  );
}

/** Um formulário só (id "mk") para todos os campos: os cartões ficam em blocos separados e apontam para ele. */
const FORM = "mk";

export function IntegrationsForm({ initial, menuUrl, bioUrl, feedUrl, feedReady, sources, storeName, autoTitle, autoDescription, conversions }: {
  conversions: ConversionsData;
  initial: MarketingSettings;
  menuUrl: string;
  bioUrl: string;
  feedUrl: string;
  feedReady: boolean;
  sources: SourceRow[] | null;
  storeName: string;
  autoTitle: string;
  autoDescription: string;
}) {
  const [s, setS] = useState<MarketingSettings>(initial);
  const [saved, setSaved] = useState<MarketingSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ block?: string; ok?: string; erro?: string }>({});
  const set = <K extends keyof MarketingSettings>(k: K, v: MarketingSettings[K]) => setS({ ...s, [k]: v });
  const links: BioLink[] = s.bioLinks.length < 6 ? [...s.bioLinks, { label: "", url: "" }] : s.bioLinks;
  const setLink = (i: number, k: keyof BioLink, v: string) => {
    const next = links.map((l, j) => (j === i ? { ...l, [k]: v } : l)).filter((l, j) => j < links.length - 1 || l.label || l.url);
    set("bioLinks", next.filter((l) => l.label || l.url));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    // a mensagem aparece no bloco do botão que salvou (Enter num campo cai no primeiro botão)
    const block = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value || "anuncios";
    setBusy(true);
    setMsg({});
    try {
      const res = await fetch("/api/configuracoes/integracoes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
      const b = (await res.json().catch(() => ({}))) as { integracoes?: MarketingSettings; erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      if (b.integracoes) {
        setS(b.integracoes);
        setSaved(b.integracoes);
      }
      setMsg({ block, ok: "Integrações salvas. O cardápio já carrega os códigos novos." });
    } catch (err) {
      setMsg({ block, erro: err instanceof Error ? err.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };

  const saveRow = (block: string) => (
    <>
      {msg.block === block && msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}
      {msg.block === block && msg.erro && <p className="field-error" role="alert">{msg.erro}</p>}
      <div><button type="submit" form={FORM} value={block} className="btn btn--primary" disabled={busy}>{busy ? "Salvando…" : "Salvar integrações"}</button></div>
    </>
  );

  const title = s.seoTitle || autoTitle;
  const desc = s.seoDescription || autoDescription;
  const fromLinks = sources?.some((r) => r.source !== "direto");

  return (
    <>
      <form id={FORM} onSubmit={save} hidden />

      <section className="panel settings-section int-anchor" id="anuncios" aria-labelledby="anuncios-t">
        <h2 id="anuncios-t">Anúncios e medição</h2>
        <p>Com o código preenchido, o cardápio avisa as plataformas de cada passo do cliente: viu o produto, colocou na sacola, foi para o pagamento e concluiu o pedido (com o valor). É isso que mostra quais anúncios venderam. Os pixels só carregam para quem aceita os cookies no aviso que aparece no início do cardápio.</p>
        <div className="fin-grid fin-grid--3">
          <Card title="Pixel do Meta" brands={["meta"]} state={saved.metaPixelId ? "ok" : "falta"}>
            <label className="field">
              <span>ID do pixel (Facebook e Instagram)</span>
              <input form={FORM} className="input num" inputMode="numeric" placeholder="Ex.: 123456789012345" value={s.metaPixelId} onChange={(e) => set("metaPixelId", e.target.value)} />
              <small className="muted">Gerenciador de Eventos, Fontes de dados: o ID do conjunto de dados (só números).</small>
            </label>
          </Card>
          <Card title="Pixel do TikTok" brands={["tiktok"]} state={saved.tiktokPixelId ? "ok" : "falta"}>
            <label className="field">
              <span>ID do pixel</span>
              <input form={FORM} className="input" placeholder="Ex.: CABCDEFG1234567890" value={s.tiktokPixelId} onChange={(e) => set("tiktokPixelId", e.target.value)} />
              <small className="muted">TikTok Ads, Ferramentas, Eventos, Web: o ID do pixel.</small>
            </label>
          </Card>
          <Card title="Google Tag Manager" brands={["tagmanager"]} state={saved.gtmId ? "ok" : "falta"}>
            <label className="field">
              <span>Código do contêiner</span>
              <input form={FORM} className="input" placeholder="GTM-XXXXXXX" value={s.gtmId} onChange={(e) => set("gtmId", e.target.value)} />
              <small className="muted">Para Google Ads e GA4. Eventos enviados: view_item, add_to_cart, begin_checkout e purchase (com valor em BRL).</small>
            </label>
          </Card>
        </div>

        <ConversionsPanel {...conversions} metaPixel={!!saved.metaPixelId} tiktokPixel={!!saved.tiktokPixelId}>
          <details className="int-help">
            <summary>Códigos de teste do envio pelo servidor (opcional)</summary>
            <p className="muted">Para conferir no Meta (Eventos de teste) e no TikTok (Test events) se as compras estão chegando. Apague depois do teste: com o código, a compra aparece só na tela de teste e não conta nos anúncios.</p>
            <div className="fin-grid">
              <label className="field"><span>Código de teste do Meta</span><input form={FORM} className="input" placeholder="TEST12345" value={s.metaTestCode} onChange={(e) => set("metaTestCode", e.target.value)} /></label>
              <label className="field"><span>Código de teste do TikTok</span><input form={FORM} className="input" placeholder="TEST12345" value={s.tiktokTestCode} onChange={(e) => set("tiktokTestCode", e.target.value)} /></label>
            </div>
          </details>
        </ConversionsPanel>
        {saveRow("anuncios")}
      </section>

      <section className="panel settings-section int-anchor" id="catalogo" aria-labelledby="catalogo-t">
        <h2 id="catalogo-t">Catálogo e links</h2>
        <Card title="XML do cardápio" state={feedReady ? "ok" : "falta"}>
          <CopyRow label="XML do cardápio" url={feedUrl} note="Catálogo para o Meta (Facebook e Instagram), o TikTok e o Google Merchant. Preço, foto e “em falta” se atualizam sozinhos. Só entram produtos com foto." />
          <details className="int-help">
            <summary>Como subir o catálogo no Meta</summary>
            <ol>
              <li>No Gerenciador de Comércio do Meta, abra o catálogo (ou crie um do tipo Comércio eletrônico).</li>
              <li>Vá em Catálogo, Fontes de dados, Adicionar itens, Feed de dados.</li>
              <li>Escolha “Usar um URL”, cole o link do XML acima e programe a atualização diária.</li>
              <li>Moeda: Real (BRL). No mesmo catálogo, ligue o Pixel do Meta para os anúncios de catálogo.</li>
            </ol>
          </details>
        </Card>

        <Card title="Link da bio" state={saved.instagram || saved.bioLinks.length ? "ok" : "falta"}>
          <CopyRow label="Cardápio" url={menuUrl} />
          <CopyRow label="Link da bio" url={bioUrl} note="Página com o botão de pedir, WhatsApp, Instagram, como chegar e os links abaixo. Cole na bio do Instagram e do TikTok." />
          <div className="fin-grid">
            <label className="field">
              <span>Instagram da loja</span>
              <span className="input-at"><span aria-hidden="true">@</span><input form={FORM} className="input" placeholder="hugospizza" value={s.instagram} onChange={(e) => set("instagram", e.target.value)} /></span>
            </label>
          </div>
          <p className="muted">Links extras (até 6), além de Fazer pedido, WhatsApp, Instagram e Como chegar, que já aparecem sozinhos.</p>
          <div className="int-links">
            {links.map((l, i) => (
              <div className="int-link" key={i}>
                <label className="field"><span>Nome do botão</span><input form={FORM} className="input" placeholder="Ex.: Promoção de terça" value={l.label} onChange={(e) => setLink(i, "label", e.target.value)} /></label>
                <label className="field"><span>Endereço</span><input form={FORM} className="input" placeholder="https://" value={l.url} onChange={(e) => setLink(i, "url", e.target.value)} /></label>
              </div>
            ))}
          </div>
          {saveRow("catalogo")}
        </Card>

        <Card title="Links com origem (UTM)" state={fromLinks ? "ok" : "falta"}>
          <UtmBuilder menuUrl={menuUrl} storeName={storeName} />
          <Sources rows={sources} />
        </Card>
      </section>

      <section className="panel settings-section int-anchor" id="google" aria-labelledby="google-t">
        <h2 id="google-t">Google</h2>
        <Card title="Título e descrição (SEO)" brands={["google"]} state="ok">
          <p className="muted">O Fornum já publica no cardápio os dados que o Google e as IAs (ChatGPT, Gemini, Perplexity) leem: nome, endereço, telefone, horário, formas de pagamento, entrega e o cardápio com preços, além de perguntas e respostas visíveis no fim do cardápio. Aqui você muda só o título e a descrição que aparecem no Google. Deixe em branco para usar o texto automático.</p>
          <div className="fin-grid">
            <label className="field">
              <span>Título no Google</span>
              <input form={FORM} className="input" maxLength={70} placeholder={autoTitle} value={s.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
              <small className={title.length > 60 ? "field-error" : "muted"}>{title.length} de 60 caracteres. Comece pelo que a pessoa procura: pizza, delivery, bairro.</small>
            </label>
            <label className="field">
              <span>Descrição no Google</span>
              <textarea form={FORM} className="input" rows={3} maxLength={170} placeholder={autoDescription} value={s.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} />
              <small className={desc.length > 155 ? "field-error" : "muted"}>{desc.length} de 155 caracteres.</small>
            </label>
          </div>
          <div className="serp" aria-label="Como aparece no Google">
            <span className="serp-url">{menuUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
            <span className="serp-title">{title}</span>
            <span className="serp-desc">{desc}</span>
          </div>
          {saveRow("google")}
        </Card>
      </section>
    </>
  );
}

function UtmBuilder({ menuUrl, storeName }: { menuUrl: string; storeName: string }) {
  const [ch, setCh] = useState(CHANNELS[0].id);
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [qr, setQr] = useState<string | null>(null);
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
      <h4>Gerador de link com UTM</h4>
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
        <CopyButton text={url} what="com UTM" label="Copiar link" className="btn btn--sm btn--primary" />
        {qr && <a className="btn btn--sm" href={qr} download={`qrcode-${slugify(storeName)}-${c.source}-${slugify(campaign) || "link"}.png`}>Baixar QR Code</a>}
      </div>
    </div>
  );
}

function Sources({ rows }: { rows: SourceRow[] | null }) {
  const total = rows?.reduce((t, r) => t + r.totalCents, 0) ?? 0;
  return (
    <div className="int-block">
      <h4>De onde vieram os pedidos (últimos 30 dias)</h4>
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
