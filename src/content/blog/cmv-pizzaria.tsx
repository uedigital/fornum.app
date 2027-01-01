import Link from "next/link";
import { CalculadoraCmv } from "./calculadoras";
import type { Post } from "./types";

export const cmvPizzaria: Post = {
  slug: "cmv-de-pizzaria-como-calcular",
  title: "CMV de pizzaria: como calcular e o que fazer com o número",
  seoTitle: "CMV de pizzaria: como calcular, com calculadora",
  description: "CMV é estoque inicial mais compras menos estoque final. Veja a conta de uma pizzaria, a faixa de referência do Sebrae e use a calculadora.",
  category: "Financeiro",
  published: "2027-01-01",
  updated: "2027-01-01",
  minutes: 5,
  answer: "O CMV (custo da mercadoria vendida) da pizzaria é o estoque do começo do mês, mais as compras, menos o estoque do fim do mês. Divida pelas vendas e multiplique por 100 para ter o percentual. O Sebrae Paraná cita de 25% a 35% das vendas como boa estimativa para restaurantes.",
  sections: [
    {
      id: "formula",
      title: "A fórmula do CMV",
      body: (
        <>
          <p><strong>CMV = estoque inicial + compras − estoque final.</strong></p>
          <p><strong>CMV em % = CMV ÷ vendas do mês × 100.</strong></p>
          <p>Exemplo: a pizzaria começou o mês com R$ 6.000 em ingredientes e embalagens, comprou R$ 14.000 e terminou com R$ 5.000. O CMV foi de R$ 15.000. Com R$ 50.000 de vendas, são 30%.</p>
          <p>Aluguel, salário, gás e motoboy não entram. São outros custos, e misturar tudo esconde o problema.</p>
        </>
      ),
    },
    {
      id: "calculadora",
      title: "Calculadora de CMV",
      body: (
        <>
          <p>Use os valores do mês fechado. Conte o estoque sempre no mesmo momento, de preferência antes de abrir no primeiro dia do mês.</p>
          <CalculadoraCmv />
        </>
      ),
    },
    {
      id: "por-sabor",
      title: "Calcule também por sabor",
      body: (
        <>
          <p>O CMV do mês diz se há um problema. A ficha técnica diz onde. Liste cada ingrediente de uma pizza grande, com a quantidade e o custo.</p>
          <div className="b-tabela">
            <table>
              <caption>Ficha de exemplo, com preços fictícios. Pizza grande de calabresa vendida a R$ 60.</caption>
              <thead><tr><th scope="col">Item</th><th scope="col">Quantidade</th><th scope="col">Custo</th></tr></thead>
              <tbody>
                <tr><th scope="row">Massa</th><td>400 g</td><td>R$ 2,40</td></tr>
                <tr><th scope="row">Molho</th><td>100 g</td><td>R$ 1,20</td></tr>
                <tr><th scope="row">Muçarela</th><td>250 g</td><td>R$ 9,50</td></tr>
                <tr><th scope="row">Calabresa e cebola</th><td>200 g</td><td>R$ 4,90</td></tr>
                <tr><th scope="row">Caixa</th><td>1</td><td>R$ 2,00</td></tr>
                <tr><th scope="row">Total</th><td>33,3% do preço</td><td>R$ 20,00</td></tr>
              </tbody>
            </table>
          </div>
          <p>No exemplo, a muçarela é quase metade do custo. Se a receita manda 250 g e a equipe coloca 300 g, são R$ 1,90 a mais por pizza. Em 800 pizzas no mês, R$ 1.520.</p>
        </>
      ),
    },
    {
      id: "o-que-fazer",
      title: "O que fazer se o CMV estiver alto",
      body: (
        <>
          <ol>
            <li>Pese o queijo e a cobertura durante uma semana. Porção sem balança é a causa mais fácil de corrigir.</li>
            <li>Compare o CMV do mês com o das fichas. Se o do mês for bem maior, procure desperdício, erro de contagem ou pizza que sai sem registro.</li>
            <li>Cote muçarela, farinha e caixa com três fornecedores.</li>
            <li>Revise o preço dos sabores com ficha mais cara, sem mexer em todos.</li>
            <li>No meio a meio, decida a regra: cobrar pelo sabor mais caro ou pela média. Cobrar pelo mais barato tira a sua margem.</li>
          </ol>
          <p>Promoção e cupom também sobem o CMV em percentual, porque a venda entra menor e o ingrediente custa o mesmo. Lance o valor que entrou de verdade.</p>
        </>
      ),
    },
    {
      id: "no-fornum",
      title: "Como acompanhar no Fornum",
      body: (
        <>
          <p>No Financeiro, você lança as notas de compra pelo arquivo XML, monta a ficha dos produtos e vê o resultado do mês com vendas, taxas, compras e custos fixos no mesmo lugar em que os pedidos entram.</p>
          <p>A comissão do aplicativo não faz parte do CMV, mas sai do mesmo bolso. Veja <Link href="/blog/cardapio-digital-sem-comissao">quanto ela custa por mês</Link>.</p>
          <figure className="b-alta">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/vendas/financeiro-cel-640.webp" width={640} height={777} loading="lazy" decoding="async" alt="Resultado do mês no Fornum com vendas, taxas, compras, custos fixos e lucro" />
            <figcaption className="v-caption">Resultado do mês no Fornum, com valores fictícios</figcaption>
          </figure>
        </>
      ),
    },
  ],
  faq: [
    ["Qual é o CMV ideal para pizzaria?", "O Sebrae Paraná cita de 25% a 35% das vendas como boa estimativa para restaurantes em geral. Compare o seu número com o dos seus próprios meses anteriores: a tendência diz mais que a média do setor."],
    ["Embalagem entra no CMV?", "No delivery, é comum incluir a caixa, porque ela sai junto com cada pizza. O importante é manter o mesmo critério todos os meses."],
    ["De quanto em quanto tempo devo calcular o CMV?", "Todo mês, no mínimo. Se o número estiver alto, conte o estoque toda semana até achar a causa."],
  ],
  sources: [{ label: "Sebrae Paraná: entendendo o CMV de restaurante", url: "https://www.sebraepr.com.br/comunidade/artigo/entendendo-o-cmv-de-restaurante-como-fazer-o-calculo-e-sua-importancia" }],
  related: ["cardapio-digital-sem-comissao", "taxa-de-entrega-por-km", "sistema-para-pizzaria-como-escolher"],
  cta: { title: "O resultado do mês, sem planilha", text: "Vendas, notas de compra e taxas no mesmo sistema em que os pedidos entram." },
};
