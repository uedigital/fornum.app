import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { FornumSymbol, Wordmark } from "@/components/brand";
import { MarketingTags } from "@/components/marketing-tags";
import { PRECO, SITE, VENDAS_SLUG } from "@/lib/vendas";
import { Board, Chat, LiveIcon, Motion, Price, Reveal, Route, Wheel } from "./vendas/bits";
import { LeadForm } from "./vendas/lead-form";
import "./vendas/vendas.css";

const TITLE = "Fornum: cardápio digital e gestão para pizzarias";
const DESCRIPTION = `Cardápio próprio, pedidos sem comissão, entrega, caixa e WhatsApp num só sistema. Lançamento: R$ ${PRECO.lancamento}/mês por 1 ano para os ${PRECO.vagas} primeiros.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${SITE}/` },
  openGraph: { type: "website", locale: "pt_BR", url: `${SITE}/`, siteName: "Fornum", title: TITLE, description: DESCRIPTION, images: [{ url: "/og-fornum.png", width: 1200, height: 630, alt: "Fornum: cardápio digital e gestão para pizzarias e restaurantes" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-fornum.png"] },
  robots: { index: true, follow: true },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE}/#org`, name: "Ué Digital", url: "https://www.uedigital.com.br/", brand: { "@type": "Brand", name: "Fornum" }, email: "contato@uedigital.com.br" },
    {
      "@type": "SoftwareApplication",
      name: "Fornum",
      url: `${SITE}/`,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Windows",
      description: "Cardápio digital próprio e sistema de gestão para pizzarias e restaurantes, com mensalidade fixa.",
      publisher: { "@id": `${SITE}/#org` },
      offers: {
        "@type": "Offer",
        price: PRECO.lancamento,
        priceCurrency: "BRL",
        description: `Lançamento: para os ${PRECO.vagas} primeiros clientes, R$ ${PRECO.lancamento} por mês durante 1 ano. Preço original R$ ${PRECO.cheio} por mês.`,
        priceSpecification: { "@type": "UnitPriceSpecification", price: PRECO.lancamento, priceCurrency: "BRL", unitText: "mês" },
      },
    },
  ],
};

const PIXELS = {
  metaPixelId: process.env.NEXT_PUBLIC_VENDAS_META_PIXEL ?? "",
  tiktokPixelId: process.env.NEXT_PUBLIC_VENDAS_TIKTOK_PIXEL ?? "",
  gtmId: process.env.NEXT_PUBLIC_VENDAS_GTM ?? "",
};

const FAQ: [string, React.ReactNode][] = [
  ["O Fornum cobra comissão por pedido?", "Não. Você paga a mensalidade fixa. Continuam à parte as tarifas de terceiros: Mercado Pago no pagamento online, iFood nos pedidos que vierem de lá e Meta nas mensagens pela API oficial do WhatsApp."],
  ["Tem fidelidade ou contrato mínimo?", <mark key="c">[PREENCHER: prazo de contrato, multa e forma de cancelamento]</mark>],
  ["Dá para migrar do sistema que uso hoje?", <>Sim para os clientes: o Fornum importa a lista completa exportada do Brendi ou uma planilha CSV com nome e telefone. Quem é importado só recebe promoção depois de aceitar. Cadastro do cardápio: <mark>[PREENCHER: quem faz e se tem custo]</mark>.</>],
  ["Preciso trocar de número para usar o WhatsApp oficial?", "Não. O número continua no aplicativo WhatsApp Business do celular e passa a funcionar também pela API oficial da Meta, que cobra da loja por mensagem."],
  ["Quanto tempo leva para começar?", <>Você envia o formulário, chamamos no WhatsApp e a nossa equipe ativa a loja. Prazo: <mark>[PREENCHER prazo de implantação]</mark>.</>],
  ["O que acontece depois de 1 ano do preço de lançamento?", `A mensalidade volta para o preço original, de R$ ${PRECO.cheio} por mês.`],
];

const Check = ({ items }: { items: string[] }) => (
  <ul className="v-list">{items.map((i) => <li key={i}>{i}</li>)}</ul>
);

export default async function VendasPage() {
  const qr = await QRCode.toString(`${SITE}/`, { type: "svg", margin: 0, color: { dark: "#3E1C13", light: "#0000" } });
  return (
    <Motion>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
      <noscript><style>{`.v-reveal{opacity:1!important;transform:none!important}@media(max-width:1023px){.v-aside{display:block!important}.v-close{display:none}}`}</style></noscript>
      <div className="vendas">
        <header className="v-header">
          <a className="v-logo" href="#inicio" aria-label="Fornum, início">
            <FornumSymbol size={34} />
            <Wordmark size={27} />
          </a>
          <Link className="v-enter" href="/entrar" prefetch={false}>Entrar</Link>
        </header>

        <main>
          <section className="v-fold v-hero" id="inicio">
            <div className="v-hero-text">
              <p className="v-kicker">Lançamento: {PRECO.vagas} primeiros clientes</p>
              <h1>Cardápio próprio e gestão da pizzaria, sem comissão por pedido</h1>
              <p className="v-sub">Pedidos, cozinha, entrega, caixa e WhatsApp num só sistema, com mensalidade fixa.</p>
              <div className="v-offer-line">
                <Price />
                <p>durante 1 ano. Preço original: R$&nbsp;{PRECO.cheio} por mês.</p>
              </div>
              <a className="v-btn" href="#inscricao" data-abrir="">Quero o preço de lançamento</a>
              <p className="v-used">Em uso na Hugo’s Pizza, em Novo Hamburgo/RS.</p>
            </div>
            <div className="v-hero-demo">
              <Board />
              <p className="v-caption">Demonstração do quadro de pedidos</p>
            </div>
          </section>

          <div className="v-body" id="inscricao">
            <div className="v-content">
              <section className="v-fold" aria-labelledby="s-cardapio">
                <Reveal className="v-split">
                  <div>
                    <LiveIcon name="cardapio" />
                    <h2 id="s-cardapio">O cliente pede no seu cardápio, não no dos outros</h2>
                    <p>Um endereço só da sua loja, para divulgar na bio, no anúncio e na embalagem.</p>
                    <Check items={["Cardápio online com link e QR Code", "Pedidos sem comissão do Fornum", "Pix e cartão pelo Mercado Pago, ou pagamento na entrega", "Endereço com taxa calculada pela rota"]} />
                  </div>
                  <div className="v-phone" aria-hidden="true">
                    <p className="v-phone-name">Sua pizzaria</p>
                    {["Calabresa", "Portuguesa", "Margherita"].map((n) => <p key={n} className="v-phone-item"><span>{n}</span><b>+</b></p>)}
                    <div className="v-qr" dangerouslySetInnerHTML={{ __html: qr }} />
                    <p className="v-phone-cap">QR do seu cardápio</p>
                  </div>
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-pedidos">
                <Reveal>
                  <div className="v-icons"><LiveIcon name="pedidos" /><LiveIcon name="cozinha" /></div>
                  <h2 id="s-pedidos">Do pedido ao forno sem papel perdido</h2>
                  <p>O pedido entra no quadro, toca o som e a cozinha enxerga na hora.</p>
                </Reveal>
                <div className="v-trio">
                  {[
                    ["Quadro de pedidos", "Colunas do turno, alerta com som e aceite automático. Arraste o pedido conforme ele avança."],
                    ["Cozinha (KDS)", "Um tablet na cozinha mostra o que preparar e avisa o balcão quando fica pronto."],
                    ["App para Windows", "Painel e WhatsApp da loja lado a lado no computador do balcão."],
                  ].map(([t, d], i) => <Reveal key={t} delay={i * 0.12} className="v-tile"><h3>{t}</h3><p>{d}</p></Reveal>)}
                </div>
              </section>

              <section className="v-fold" aria-labelledby="s-entrega">
                <Reveal>
                  <div className="v-icons"><LiveIcon name="entrega" /><LiveIcon name="motoboys" /></div>
                  <h2 id="s-entrega">Taxa certa e motoboy no mapa</h2>
                  <p>A entrega é cobrada pela distância da rota, não por chute de bairro.</p>
                </Reveal>
                <Route />
                <Reveal>
                  <Check items={["Faixas por km, com a taxa do cliente e o repasse do motoboy", "Cada motoboy recebe um link pessoal com a rota", "GPS durante o turno, se o motoboy ligar", "Entrega confirmada pelo código do cliente e acerto do turno"]} />
                </Reveal>
              </section>

              <section className="v-fold v-fold--dark" aria-labelledby="s-caixa">
                <Reveal>
                  <div className="v-icons v-icons--chip"><LiveIcon name="caixa" /><LiveIcon name="financeiro" /></div>
                  <h2 id="s-caixa">Saiba para onde o dinheiro foi</h2>
                  <p>Caixa do turno e resultado do mês no mesmo lugar em que os pedidos entram.</p>
                </Reveal>
                <div className="v-trio">
                  {[
                    ["Caixa", "Abertura, fechamento, entradas e saídas, sempre com o registro de quem fez."],
                    ["Notas e CMV", "Lance a nota pelo XML e acompanhe o custo da mercadoria vendida."],
                    ["Maquininha", "As taxas de pagamento entram na conta do resultado."],
                  ].map(([t, d], i) => <Reveal key={t} delay={i * 0.12} className="v-tile"><h3>{t}</h3><p>{d}</p></Reveal>)}
                </div>
              </section>

              <section className="v-fold" aria-labelledby="s-whats">
                <Reveal className="v-split">
                  <div>
                    <div className="v-icons"><LiveIcon name="clientes" /><LiveIcon name="atendente" /></div>
                    <h2 id="s-whats">O WhatsApp atende e traz o cliente de volta</h2>
                    <p>A base de clientes é da sua loja: quem pede, quanto e há quanto tempo sumiu.</p>
                    <Check items={["WhatsApp pela API oficial da Meta", "Campanhas para quem aceitou receber", "Atendente com IA que tira dúvidas, monta a sacola e chama uma pessoa quando precisa"]} />
                  </div>
                  <Chat lines={[
                    { from: "cliente", text: "Boa noite! Vocês entregam no Centro?" },
                    { from: "loja", text: "Entregamos sim. Me passa a rua e o número que eu calculo a taxa." },
                    { from: "cliente", text: "Quero uma calabresa grande." },
                    { from: "loja", text: "Montei sua sacola. É só abrir o link e confirmar." },
                  ]} />
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-premios">
                <Reveal className="v-split">
                  <div>
                    <LiveIcon name="mais" />
                    <h2 id="s-premios">Motivo para pedir de novo</h2>
                    <p>Cashback e roleta de prêmios dentro do seu cardápio. Você escolhe se liga e define as regras.</p>
                    <Check items={["Cashback por pedido finalizado, com validade", "Saldo identificado pelo WhatsApp do cliente", "Roleta com os prêmios e as chances que você configurar", "Prêmio aplicado no pagamento"]} />
                  </div>
                  <Wheel />
                </Reveal>
              </section>

              <section className="v-fold" aria-labelledby="s-integra">
                <Reveal>
                  <LiveIcon name="integracoes" />
                  <h2 id="s-integra">Ligado ao que a loja já usa</h2>
                  <p>Os pedidos e os anúncios conversam com o mesmo sistema.</p>
                </Reveal>
                <div className="v-grid2">
                  {[
                    ["iFood", "Os pedidos do iFood caem no mesmo quadro."],
                    ["99Food e Keeta", "Em breve."],
                    ["Anúncios", "Pixel da Meta e do TikTok, API de Conversões (CAPI), Google Tag Manager e origem por UTM."],
                    ["Mercado Pago", "Pix e cartão de crédito no próprio cardápio."],
                  ].map(([t, d], i) => <Reveal key={t} delay={i * 0.08} className="v-tile"><h3>{t}</h3><p>{d}</p></Reveal>)}
                </div>
              </section>

              <section className="v-fold v-fold--brand" aria-labelledby="s-preco">
                <Reveal>
                  <h2 id="s-preco">Preço de lançamento</h2>
                  <p>Lançamento: para os {PRECO.vagas} primeiros clientes, R$&nbsp;{PRECO.lancamento} por mês durante 1 ano. Preço original R$&nbsp;{PRECO.cheio} por mês.</p>
                </Reveal>
                <Reveal className="v-pricebox">
                  <Price className="v-price--big" />
                  <Check items={["Cardápio, pedidos, cozinha e entrega", "Caixa, financeiro e clientes", "WhatsApp, atendente com IA, cashback e roleta", "Sem comissão do Fornum por pedido"]} />
                  <a className="v-btn" href="#inscricao" data-abrir="">Quero o preço de lançamento</a>
                </Reveal>
              </section>

              <section className="v-fold" aria-labelledby="s-faq">
                <Reveal>
                  <h2 id="s-faq">Perguntas frequentes</h2>
                  <div className="v-faq">
                    {FAQ.map(([q, a]) => (
                      <details key={q} name="faq">
                        <summary>{q}</summary>
                        <p>{a}</p>
                      </details>
                    ))}
                  </div>
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt v-fold--end" aria-labelledby="s-fim">
                <Reveal className="v-end">
                  <FornumSymbol size={72} />
                  <h2 id="s-fim">Sua loja com cardápio próprio e mensalidade que não cresce a cada pedido</h2>
                  <p>Deixe seu WhatsApp e garanta a condição de lançamento.</p>
                  <a className="v-btn" href="#inscricao" data-abrir="">Quero o preço de lançamento</a>
                </Reveal>
                <footer className="v-foot">
                  <p>Fornum, um produto Ué Digital. <a href="mailto:contato@uedigital.com.br">contato@uedigital.com.br</a></p>
                  <nav aria-label="Documentos e acesso">
                    <Link href="/privacidade" prefetch={false}>Privacidade</Link>
                    <Link href="/termos" prefetch={false}>Termos de uso</Link>
                    <Link href="/entrar" prefetch={false}>Entrar</Link>
                  </nav>
                </footer>
              </section>
            </div>
            <LeadForm />
          </div>
        </main>
        {(PIXELS.metaPixelId || PIXELS.tiktokPixelId || PIXELS.gtmId) && (
          <MarketingTags slug={VENDAS_SLUG} storeName="Fornum" {...PIXELS} bannerText="O Fornum usa cookies para saber quais anúncios e links trazem contatos. O site funciona igual se você rejeitar." />
        )}
      </div>
    </Motion>
  );
}
