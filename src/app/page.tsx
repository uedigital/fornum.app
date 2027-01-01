import type { Metadata } from "next";
import Link from "next/link";
import { FornumSymbol, Wordmark } from "@/components/brand";
import { MarketingTags } from "@/components/marketing-tags";
import { CONVERSAS_IA, CUSTO_META, GARANTIA, IMPLANTACAO, PLANOS, SITE, VAGAS, VENDAS_SLUG } from "@/lib/vendas";
import { LiveIcon, MapaRota, MenuScroll, Motion, Price, Reveal, RouletteDemo } from "./vendas/bits";
import { LeadForm } from "./vendas/lead-form";
import "./vendas/vendas.css";

const { essencial, ia } = PLANOS;
const TITLE = "Cardápio digital e sistema para restaurante | Fornum";
const DESCRIPTION = `Cardápio digital, pedidos e motoboys para restaurante e pizzaria, sem comissão por pedido. R$ ${essencial.lancamento}/mês para os ${VAGAS} primeiros clientes.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${SITE}/` },
  openGraph: { type: "website", locale: "pt_BR", url: `${SITE}/`, siteName: "Fornum", title: TITLE, description: DESCRIPTION, images: [{ url: "/og-fornum.png", width: 1200, height: 630, alt: "Fornum: cardápio próprio e gestão do seu restaurante, sem comissão por pedido" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-fornum.png"] },
  robots: { index: true, follow: true },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE}/#org`, name: "Ué Digital", url: "https://www.uedigital.com.br/", brand: { "@type": "Brand", name: "Fornum" }, email: "contato@uedigital.com.br" },
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "Fornum", alternateName: "Fornum App", url: `${SITE}/`, inLanguage: "pt-BR", publisher: { "@id": `${SITE}/#org` } },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE}/#app`,
      name: "Fornum",
      url: `${SITE}/`,
      image: `${SITE}/og-fornum.png`,
      inLanguage: "pt-BR",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Windows",
      description: "Cardápio digital próprio e sistema de gestão para pizzarias e restaurantes, com mensalidade fixa.",
      publisher: { "@id": `${SITE}/#org` },
      offers: Object.values(PLANOS).map((pl) => ({
        "@type": "Offer",
        name: `Plano ${pl.nome}`,
        price: pl.lancamento,
        priceCurrency: "BRL",
        description: `Lançamento: para os ${VAGAS} primeiros clientes, R$ ${pl.lancamento} por mês, preço garantido por ${GARANTIA}. Preço normal R$ ${pl.cheio} por mês.${pl === ia ? ` Inclui até ${CONVERSAS_IA} conversas por mês no atendente IA.` : ""}`,
        priceSpecification: { "@type": "UnitPriceSpecification", price: pl.lancamento, priceCurrency: "BRL", unitText: "mês" },
      })),
    },
  ],
};

const PIXELS = {
  metaPixelId: process.env.NEXT_PUBLIC_VENDAS_META_PIXEL ?? "",
  tiktokPixelId: process.env.NEXT_PUBLIC_VENDAS_TIKTOK_PIXEL ?? "",
  gtmId: process.env.NEXT_PUBLIC_VENDAS_GTM ?? "",
};

const FAQ: [string, React.ReactNode][] = [
  ["O que é o Fornum?", "O Fornum é um sistema para restaurantes e pizzarias que junta cardápio digital próprio, quadro de pedidos, tela da cozinha, mesas, entrega com motoboys, caixa, financeiro e WhatsApp oficial. O restaurante paga uma mensalidade fixa, sem comissão do Fornum por pedido."],
  ["O Fornum serve para pizzaria?", "Sim. O pedido aceita sabores meio a meio, borda e adicionais, a comanda sai impressa e a taxa de entrega é calculada pela distância da rota."],
  ["O Fornum cobra comissão por pedido?", "Não. Você paga a mensalidade fixa. Continuam à parte as tarifas de terceiros: Mercado Pago no pagamento online, iFood nos pedidos que vierem de lá e Meta nas mensagens do WhatsApp oficial acima da franquia gratuita."],
  ["Dá para migrar do sistema que uso hoje?", "Sim, para os clientes: o Fornum importa a lista completa de clientes exportada em planilha CSV com nome e telefone (se o seu sistema atual permitir exportar). Quem é importado só recebe promoção depois de aceitar. O cadastro do cardápio a gente faz de graça para os 30 primeiros clientes."],
  ["O WhatsApp oficial tem custo?", CUSTO_META],
  ["Quantas conversas o atendente IA inclui?", `O plano com atendente IA inclui até ${CONVERSAS_IA} conversas por mês. Acima disso, a gente combina.`],
  ["Quanto custa a implantação?", `R$ ${IMPLANTACAO} pela implantação do cardápio, grátis para os ${VAGAS} primeiros.`],
  ["O que fica no cadastro do cliente?", "Nome, WhatsApp, e-mail e o histórico de pedidos. A base é da sua loja."],
  ["Preciso trocar de número para usar o WhatsApp oficial?", "Não. O número continua no aplicativo WhatsApp Business do celular e passa a funcionar também pela API oficial da Meta, que cobra da loja as mensagens acima da franquia gratuita."],
  ["Quanto tempo leva para começar?", <>Você envia o formulário, chamamos no WhatsApp e a nossa equipe ativa a loja. O prazo depende do tamanho do cardápio e a gente combina na conversa.</>],
  ["O que acontece depois de 6 meses do preço de lançamento?", `O preço de lançamento é garantido por ${GARANTIA}. Depois, a mensalidade volta para o preço normal do plano: R$ ${essencial.cheio} por mês no Essencial e R$ ${ia.cheio} por mês com atendente IA.`],
];

const MAPA = `https://maps.google.com/maps?saddr=${encodeURIComponent("Praça do Imigrante, Novo Hamburgo, RS")}&daddr=${encodeURIComponent("Rua Bento Gonçalves, Novo Hamburgo, RS")}&output=embed`;

const Selos = ({ items }: { items: string[] }) => (
  <ul className="v-badges" aria-label="Destaques">{items.map((i) => <li key={i}>{i}</li>)}</ul>
);

/** Captura do sistema. `cel` troca por um recorte legível em telas estreitas. */
function Shot({ name, widths, w, h, alt, cel, sizes = "(max-width: 1023px) 92vw, 60vw", caption, className = "" }: {
  name: string; widths: number[]; w: number; h: number; alt: string; cel?: { width: number; w: number; h: number }; sizes?: string; caption?: React.ReactNode; className?: string;
}) {
  return (
    <figure className={`v-shot ${className}`}>
      <picture>
        {cel && <source media="(max-width: 700px)" srcSet={`/vendas/${name}-cel-${cel.width}.webp`} width={cel.w} height={cel.h} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/vendas/${name}-${widths[0]}.webp`} srcSet={widths.map((x) => `/vendas/${name}-${x}.webp ${x}w`).join(", ")} sizes={sizes} width={w} height={h} loading="lazy" decoding="async" alt={alt} />
      </picture>
      {caption && <figcaption className="v-caption">{caption}</figcaption>}
    </figure>
  );
}

const Check = ({ items }: { items: string[] }) => (
  <ul className="v-list">{items.map((i) => <li key={i}>{i}</li>)}</ul>
);

export default function VendasPage() {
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
              <p className="v-selo"><strong>Lançamento:</strong> preço especial para os {VAGAS} primeiros clientes</p>
              <h1>Cardápio próprio e gestão do seu restaurante, sem comissão por pedido</h1>
              <ul className="v-pilares">
                {([["cardapio", "Cardápio próprio"], ["pedidos", "Gestão do seu restaurante"], ["motoboys", "Controle de entrega por motoboy"], ["atendente", "WhatsApp API oficial"]] as const).map(([icon, t]) => (
                  <li key={icon}><LiveIcon name={icon} size={40} /><span>{t}</span></li>
                ))}
              </ul>
              <div className="v-oferta">
                <div className="v-oferta-planos">
                  {Object.values(PLANOS).map((pl) => (
                    <div key={pl.nome}>
                      <p>{pl.nome}</p>
                      <Price cheio={pl.cheio} novo={pl.lancamento} />
                    </div>
                  ))}
                </div>
                <p className="v-oferta-nota">Preço de lançamento garantido por {GARANTIA}. Implantação do cardápio (R$&nbsp;{IMPLANTACAO}) grátis.</p>
              </div>
              <a className="v-btn" href="#inscricao" data-abrir="">Quero o preço de lançamento</a>
              <Selos items={["Pix e cartão", "Comanda automática", "Código de entrega", "WhatsApp oficial"]} />
            </div>
            <figure className="v-duo">
              <div className="v-monitor">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/vendas/quadro-960.webp" srcSet="/vendas/quadro-640.webp 640w, /vendas/quadro-960.webp 960w, /vendas/quadro-1366.webp 1366w" sizes="(max-width: 1023px) 92vw, 56vw" width={1366} height={768} fetchPriority="high" alt="Quadro de pedidos do Fornum no computador, com as colunas Em análise, Em preparo, Pronto e Em entrega" />
              </div>
              <div className="v-duo-fone">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/vendas/cardapio-celular-240.webp" srcSet="/vendas/cardapio-celular-240.webp 240w, /vendas/cardapio-celular-420.webp 420w" sizes="(max-width: 1023px) 26vw, 14vw" width={420} height={909} alt="Cardápio online do Fornum aberto no celular" />
              </div>
              <figcaption className="v-caption">Telas do sistema com dados fictícios</figcaption>
            </figure>
          </section>

          <div className="v-body" id="inscricao">
            <div className="v-content">
              <section className="v-fold" aria-labelledby="s-cardapio">
                <Reveal className="v-split v-split--fone">
                  <div>
                    <LiveIcon name="cardapio" />
                    <h2 id="s-cardapio">O cliente pede no seu cardápio, não no dos outros</h2>
                    <p>Um endereço só da sua loja, para divulgar na bio, no anúncio e na embalagem.</p>
                    <Selos items={["Sem comissão por pedido", "Link e QR Code", "Pix e cartão"]} />
                    <Check items={["Cardápio online com fotos e categorias", "Pagamento na entrega, se o cliente preferir", "Endereço com taxa calculada pela rota"]} />
                    <div className="v-pagamento">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/marcas/mercadopago.svg" width={160} height={48} loading="lazy" alt="Mercado Pago" />
                      <h3>Pagamento online processado pelo Mercado Pago</h3>
                      <p>Pix ou cartão de crédito, em ambiente seguro do Mercado Pago. O dinheiro cai na conta do restaurante pelo Mercado Pago.</p>
                    </div>
                  </div>
                  <MenuScroll />
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-pedidos">
                <div className="v-pedidos">
                  <div>
                    <Reveal>
                      <div className="v-icons"><LiveIcon name="pedidos" /><LiveIcon name="cozinha" /></div>
                      <h2 id="s-pedidos">Do pedido ao forno, sem papel perdido.</h2>
                      <p>O pedido entra no quadro com alerta sonoro, aparece na cozinha e sai impresso na comanda.</p>
                      <Selos items={["Alerta sonoro", "Aceite automático", "Cozinha no tablet", "Comanda automática"]} />
                    </Reveal>
                    <Reveal>
                      <Shot name="cozinha" widths={[800, 1280]} w={1280} h={640} cel={{ width: 720, w: 720, h: 535 }} alt="Tela da cozinha com quatro pedidos em preparo, itens, observações e botão Pronto" caption="Cozinha (KDS): o que preparar, com aviso ao balcão quando fica pronto" />
                    </Reveal>
                    <ul className="v-passos">
                      {[
                        ["Quadro de pedidos", "Colunas do turno. No app para Windows, o painel fica ao lado do WhatsApp da loja."],
                        ["Impressão", "Comanda em formato de cupom no computador do caixa, automática se você ligar."],
                      ].map(([t, d], i) => <li key={t}><Reveal delay={i * 0.12} className="v-tile"><h3>{t}</h3><p>{d}</p></Reveal></li>)}
                    </ul>
                  </div>
                  <Reveal delay={0.15}>
                    <Shot className="v-comanda" name="comanda" widths={[360, 516]} w={516} h={1648} sizes="240px" alt="Comanda impressa de um pedido fictício, com itens, total e troco" caption="Comanda impressa" />
                  </Reveal>
                </div>
              </section>

              <section className="v-fold" aria-labelledby="s-salao">
                <Reveal className="v-split v-split--fone">
                  <div>
                    <LiveIcon name="mesas" />
                    <h2 id="s-salao">Modo garçom: o salão no celular</h2>
                    <p>O garçom abre a mesa e lança o pedido ali mesmo. Cada rodada vai direto para a cozinha.</p>
                    <Selos items={["Modo garçom", "Meio a meio", "Taxa de serviço"]} />
                    <Check items={["Sabores meio a meio, borda e adicionais", "Quantidade e observação para a cozinha", "Conta da mesa com taxa de serviço"]} />
                  </div>
                  <figure className="v-device v-device--grande">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vendas/mesas-garcom-360.webp" srcSet="/vendas/mesas-garcom-360.webp 360w, /vendas/mesas-garcom-600.webp 600w" sizes="(max-width: 700px) 78vw, 320px" width={600} height={1169} loading="lazy" alt="Tela Mesas no celular: pizza meio a meio com borda, adicionais e observação" />
                  </figure>
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-entrega">
                <Reveal>
                  <div className="v-icons"><LiveIcon name="entrega" /><LiveIcon name="motoboys" /></div>
                  <h2 id="s-entrega">Taxa certa e motoboy com a rota na mão</h2>
                  <p>A entrega é cobrada pela distância da rota, não por chute de bairro.</p>
                  <Selos items={["Taxa por distância", "Rota no celular", "Código de entrega", "Acerto do turno"]} />
                </Reveal>
                <div className="v-entrega">
                  <Reveal>
                    <Shot className="v-motoboy" name="motoboy" widths={[360, 640]} w={640} h={1005} sizes="(max-width: 700px) 92vw, 340px" alt="Tela do motoboy no celular: endereço, valor a cobrar, troco, botão de rota e campo do código de entrega" caption="O que o motoboy vê" />
                  </Reveal>
                  <div className="v-entrega-lado">
                    <MapaRota src={MAPA} />
                    <div className="v-tile">
                      <h3>Em cada entrega, o Fornum</h3>
                      <Check items={["Cobra a taxa pela distância calculada pelo Google Maps", "Manda o link da rota para o motoboy", "Confirma a entrega com o código do cliente", "Informa o tempo estimado"]} />
                      <p>Você define as faixas por km e o repasse. O GPS aparece no mapa se o motoboy ligar.</p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="v-fold v-fold--dark" aria-labelledby="s-caixa">
                <Reveal>
                  <div className="v-icons v-icons--chip"><LiveIcon name="caixa" /><LiveIcon name="financeiro" /></div>
                  <h2 id="s-caixa">Saiba para onde o dinheiro foi</h2>
                  <p>Caixa do turno e resultado do mês no mesmo lugar em que os pedidos entram.</p>
                  <Selos items={["Caixa do turno", "Nota pelo XML", "CMV", "Taxas da maquininha"]} />
                </Reveal>
                <div className="v-dinheiro">
                  <Reveal>
                    <figure className="v-shot">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/vendas/financeiro-cel-640.webp" width={640} height={777} loading="lazy" decoding="async" alt="Resultado do mês com vendas, taxas, compras, custos fixos e lucro, em valores fictícios" />
                      <figcaption className="v-caption">Resultado do mês: notas de compra, custo da mercadoria vendida (CMV) e taxas de pagamento na conta</figcaption>
                    </figure>
                  </Reveal>
                  <Reveal delay={0.12}>
                    <figure className="v-shot">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/vendas/caixa-cel-640.webp" width={640} height={1019} loading="lazy" decoding="async" alt="Caixa do turno com troco inicial, vendas recebidas, saídas e dinheiro na gaveta" />
                      <figcaption className="v-caption">Caixa: abertura, fechamento, entradas e saídas, com o registro de quem fez</figcaption>
                    </figure>
                  </Reveal>
                </div>
              </section>

              <section className="v-fold" aria-labelledby="s-whats">
                <Reveal>
                  <div className="v-icons"><LiveIcon name="atendente" /></div>
                  <h2 id="s-whats">O atendente IA responde no WhatsApp da loja</h2>
                  <p>Tira dúvidas, monta a sacola e chama uma pessoa quando precisa. Você acompanha cada conversa no painel.</p>
                  <Selos items={["WhatsApp oficial", "Atendente com IA", `Até ${CONVERSAS_IA} conversas por mês`, "Histórico no painel"]} />
                </Reveal>
                <Reveal>
                  <Shot name="atendente" widths={[800, 1200]} w={1200} h={868} cel={{ width: 640, w: 636, h: 1446 }} alt="Painel do atendente IA com uma conversa fictícia: entrega, taxa, sacola montada e pagamento por Pix" caption="Painel do atendente com uma conversa fictícia" />
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-clientes">
                <Reveal>
                  <LiveIcon name="clientes" />
                  <h2 id="s-clientes">Traga o cliente de volta</h2>
                  <p>A base é da sua loja: quem pede, quanto e há quanto tempo sumiu.</p>
                  <Selos items={["Campanhas no WhatsApp", "Só para quem aceitou", "Importa planilha", "Sumidos há 90 dias"]} />
                </Reveal>
                <Reveal>
                  <Shot name="clientes" widths={[800, 1200]} w={1200} h={733} cel={{ width: 640, w: 640, h: 1125 }} alt="Tela Clientes com pedidos, último pedido, ticket médio e situação de clientes fictícios" caption="Tela Clientes com dados fictícios" />
                </Reveal>
              </section>

              <section className="v-fold" aria-labelledby="s-premios">
                <Reveal className="v-split v-split--roleta">
                  <div>
                    <LiveIcon name="mais" />
                    <h2 id="s-premios">Motivo para pedir de novo</h2>
                    <p>Cashback e roleta de prêmios dentro do seu cardápio. Você escolhe se liga e define as regras.</p>
                    <Selos items={["Cashback", "Roleta de prêmios", "Teto semanal"]} />
                    <Check items={["O cliente gira a roleta ao entrar no cardápio", "Você escolhe os prêmios e as chances, com teto semanal", "Prêmio aplicado no pagamento", "Cashback por pedido finalizado, com validade e saldo pelo WhatsApp"]} />
                  </div>
                  <RouletteDemo />
                </Reveal>
              </section>

              <section className="v-fold v-fold--alt" aria-labelledby="s-integra">
                <Reveal>
                  <LiveIcon name="integracoes" />
                  <h2 id="s-integra">Ligado ao que a loja já usa</h2>
                  <p>Os pedidos e os anúncios conversam com o mesmo sistema.</p>
                  <Selos items={["Pixel e CAPI", "Google Tag Manager", "Origem por UTM"]} />
                </Reveal>
                <div className="v-grid2">
                  {[
                    ["ifood", "iFood", 48, "Em integração", "Aguardando a liberação do iFood. Depois de liberado, os pedidos de lá entram no mesmo quadro."],
                    ["99food", "99Food", 120, "Em homologação", "A integração está em análise na 99Food."],
                    ["keeta", "Keeta", 120, "Em breve", "Integração ainda não disponível."],
                    ["mercadopago", "Mercado Pago", 160, "Pagamento online", "Pix e cartão de crédito no próprio cardápio."],
                  ].map(([slug, nome, w, status, d], i) => (
                    <Reveal key={slug} delay={i * 0.08} className="v-tile v-marca">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/marcas/${slug}.svg`} width={w as number} height={48} loading="lazy" alt={nome as string} />
                      <p className="v-status">{status}</p>
                      <p>{d}</p>
                    </Reveal>
                  ))}
                </div>
                <p>Anúncios: Pixel da Meta e do TikTok, API de Conversões (CAPI), Google Tag Manager e origem por UTM.</p>
              </section>

              <section className="v-fold v-fold--brand" aria-labelledby="s-preco">
                <Reveal>
                  <h2 id="s-preco">Preço de lançamento</h2>
                  <p>Para os {VAGAS} primeiros clientes, garantido por {GARANTIA}. Implantação do cardápio: <s>R$&nbsp;{IMPLANTACAO}</s> grátis.</p>
                  <Selos items={["Mensalidade fixa", "Sem comissão por pedido", "Implantação grátis"]} />
                </Reveal>
                <div className="v-planos">
                  {Object.entries(PLANOS).map(([id, pl], i) => (
                    <Reveal key={id} delay={i * 0.12} className="v-pricebox">
                      <h3>{id === "ia" ? "Plano com Atendente IA" : "Plano Essencial"}</h3>
                      <Price cheio={pl.cheio} novo={pl.lancamento} />
                      <Check items={id === "ia"
                        ? ["Tudo do plano Essencial", "Atendente com IA no WhatsApp: tira dúvidas, monta a sacola e chama uma pessoa quando precisa", `Até ${CONVERSAS_IA} conversas por mês no atendente IA`]
                        : ["Cardápio, pedidos, cozinha, mesas e entrega", "Caixa, financeiro e clientes", "WhatsApp pela API oficial, cashback e roleta", "Sem comissão do Fornum por pedido"]} />
                      <a className="v-btn" href="#inscricao" data-abrir="" data-plano={pl.nome}>{id === "ia" ? "Quero com atendente IA" : "Quero o Essencial"}</a>
                    </Reveal>
                  ))}
                </div>
                <p className="v-meta">{CUSTO_META}</p>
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
                    <Link href="/blog" prefetch={false}>Blog</Link>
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
