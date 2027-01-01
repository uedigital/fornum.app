import Link from "next/link";
import type { Post } from "./types";

export const taxaEntrega: Post = {
  slug: "taxa-de-entrega-por-km",
  title: "Taxa de entrega por km: como calcular sem ter prejuízo",
  seoTitle: "Taxa de entrega por km: como calcular no delivery",
  description: "Fórmula para achar a taxa de entrega por quilômetro, exemplo com custo por turno e tabela de faixas pronta para adaptar à sua pizzaria.",
  category: "Entrega",
  published: "2027-01-01",
  updated: "2027-01-01",
  minutes: 5,
  answer: "Para calcular a taxa de entrega por km, some o que você paga aos motoboys no turno (diária, repasse e ajuda de combustível) e divida pelos quilômetros rodados em entregas. O resultado é o custo por km. Cobre uma taxa mínima para as corridas curtas e, acima dela, faixas por distância da rota.",
  sections: [
    {
      id: "formula",
      title: "A fórmula do custo por quilômetro",
      body: (
        <>
          <p><strong>Custo por km = tudo o que você pagou pela entrega no turno ÷ quilômetros das entregas do turno.</strong></p>
          <p>Conte a distância só de ida, da loja até o cliente, porque é ela que você vai usar para cobrar. A volta já está embutida no que você paga ao motoboy.</p>
          <p>Exemplo: num turno, dois motoboys receberam R$ 80 de diária cada e R$ 4 por entrega. Foram 40 entregas, com média de 3 km. O custo foi de R$ 160 + R$ 160 = R$ 320, e a distância, 120 km. Dá R$ 2,67 por km, ou R$ 8 por entrega em média.</p>
        </>
      ),
    },
    {
      id: "faixas",
      title: "Transforme o custo em faixas",
      body: (
        <>
          <p>Cobrar o valor exato por km confunde o cliente e deixa a corrida curta barata demais. Faixas resolvem os dois problemas: a primeira cobre o custo fixo de sair da loja, e as outras sobem com a distância.</p>
          <div className="b-tabela">
            <table>
              <caption>Faixas de exemplo para o turno acima, com custo médio de R$ 8 por entrega. Adapte aos seus números.</caption>
              <thead><tr><th scope="col">Distância pela rota</th><th scope="col">Taxa</th></tr></thead>
              <tbody>
                <tr><th scope="row">Até 2 km</th><td>R$ 6</td></tr>
                <tr><th scope="row">De 2 a 4 km</th><td>R$ 8</td></tr>
                <tr><th scope="row">De 4 a 6 km</th><td>R$ 12</td></tr>
                <tr><th scope="row">De 6 a 8 km</th><td>R$ 16</td></tr>
              </tbody>
            </table>
          </div>
          <p>Para conferir, aplique as faixas às entregas da semana passada e some. Se o total ficou abaixo do que você pagou, ajuste antes de publicar.</p>
        </>
      ),
    },
    {
      id: "bairro-ou-km",
      title: "Por bairro ou por quilômetro?",
      body: (
        <>
          <p>A taxa por bairro é simples de decorar, mas erra nas bordas: num bairro grande, um cliente está a 1 km e outro a 5 km, e os dois pagam igual. Você perde dinheiro com o segundo e afasta o primeiro.</p>
          <p>A taxa por km é mais justa, desde que use a distância da rota. Em linha reta, um rio, uma rodovia ou um morro fazem 2 km virarem 5.</p>
          <p>Ficar com o bairro faz sentido em cidade pequena, com poucos bairros e distâncias parecidas.</p>
        </>
      ),
    },
    {
      id: "entrega-gratis",
      title: "Quando oferecer entrega grátis",
      body: (
        <>
          <p>Entrega grátis tem custo, e ele sai da sua margem. Com custo de R$ 8 por entrega e margem de 30% depois dos ingredientes e das taxas, o pedido precisa trazer uns R$ 27 a mais para empatar (8 ÷ 0,30).</p>
          <p>Use a entrega grátis para aumentar o valor do pedido, com mínimo acima do seu ticket médio, e limite às primeiras faixas de distância. Para saber a sua margem, comece pelo <Link href="/blog/cmv-de-pizzaria-como-calcular">CMV da pizzaria</Link>.</p>
        </>
      ),
    },
    {
      id: "no-fornum",
      title: "Como o Fornum calcula",
      body: (
        <>
          <p>Você cadastra as faixas por km e o repasse do motoboy. Quando o cliente digita o endereço, o cardápio mede a rota pelo Google Maps e mostra a taxa antes do pagamento. O motoboy recebe o link da rota no celular, e a entrega é confirmada com um código do cliente.</p>
          <figure className="b-alta">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/vendas/motoboy-360.webp" srcSet="/vendas/motoboy-360.webp 360w, /vendas/motoboy-640.webp 640w" sizes="320px" width={640} height={1005} loading="lazy" decoding="async" alt="Tela do motoboy no Fornum com endereço, valor a cobrar, troco, botão de rota e campo do código de entrega" />
            <figcaption className="v-caption">O que o motoboy vê, com dados fictícios</figcaption>
          </figure>
        </>
      ),
    },
  ],
  faq: [
    ["Quanto cobrar de taxa de entrega por km?", "Não existe um valor único. Divida o que você paga pela entrega no turno pelos quilômetros rodados até os clientes. No exemplo deste artigo, o custo foi de R$ 2,67 por km."],
    ["A taxa de entrega deve ir toda para o motoboy?", "Depende do combinado. Muitas lojas repassam um valor por entrega e usam o restante para cobrir a diária. Deixe a regra escrita e feche o acerto no fim do turno."],
    ["Devo medir a distância em linha reta ou pela rota?", "Pela rota. É o caminho que o motoboy faz e pelo qual você paga. A linha reta quase sempre dá uma distância menor que a real."],
  ],
  sources: [],
  related: ["cmv-de-pizzaria-como-calcular", "cardapio-digital-sem-comissao", "sistema-para-pizzaria-como-escolher"],
  cta: { title: "Taxa certa em cada endereço", text: "O cardápio do Fornum calcula a entrega pela rota e manda o caminho para o motoboy." },
};
