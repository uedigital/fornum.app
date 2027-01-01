import Link from "next/link";
import { CONVERSAS_IA, GARANTIA, PLANOS, VAGAS } from "@/lib/vendas";
import type { Post } from "./types";

const { essencial, ia } = PLANOS;

export const sistemaPizzaria: Post = {
  slug: "sistema-para-pizzaria-como-escolher",
  title: "Sistema para pizzaria: como escolher sem se arrepender",
  seoTitle: "Sistema para pizzaria: como escolher em 9 perguntas",
  description: "As 9 perguntas para fazer ao vendedor antes de assinar um sistema para pizzaria: meio a meio, cozinha, entrega, custo total e saída dos seus dados.",
  category: "Gestão",
  published: "2027-01-01",
  updated: "2027-01-01",
  minutes: 6,
  answer: "Um bom sistema para pizzaria precisa lidar com meio a meio, borda e adicionais sem gambiarra, mandar o pedido para a cozinha sozinho, calcular a entrega e fechar o caixa no mesmo lugar. Antes de assinar, some mensalidade, comissão, implantação e taxas, e confirme se você consegue levar a sua lista de clientes embora.",
  sections: [
    {
      id: "o-que-precisa-ter",
      title: "O que um sistema para pizzaria precisa ter",
      body: (
        <>
          <p>Pizzaria tem particularidades que um sistema genérico de restaurante costuma resolver mal. A pizza meio a meio precisa de regra de preço. A borda e os adicionais mudam o valor e a comanda. O pico se concentra em poucas horas da noite.</p>
          <div className="b-tabela">
            <table>
              <caption>Função, e o que pedir para ver na demonstração</caption>
              <thead><tr><th scope="col">Função</th><th scope="col">Peça para ver</th></tr></thead>
              <tbody>
                <tr><th scope="row">Meio a meio</th><td>Uma pizza com dois sabores de preços diferentes, borda e um adicional, do cardápio até a comanda.</td></tr>
                <tr><th scope="row">Cozinha</th><td>O pedido chegando na tela ou na impressora sem ninguém digitar de novo.</td></tr>
                <tr><th scope="row">Entrega</th><td>A taxa de um endereço perto e de outro longe.</td></tr>
                <tr><th scope="row">Caixa</th><td>Abertura com troco, uma saída de dinheiro e o fechamento do turno.</td></tr>
                <tr><th scope="row">Clientes</th><td>A lista de quem não pede há 90 dias.</td></tr>
              </tbody>
            </table>
          </div>
        </>
      ),
    },
    {
      id: "nove-perguntas",
      title: "9 perguntas para fazer antes de assinar",
      body: (
        <ol>
          <li>Existe comissão por pedido, além da mensalidade?</li>
          <li>Quanto custa a implantação, e quem cadastra o cardápio?</li>
          <li>O preço anunciado vale até quando? Quanto passa a ser depois?</li>
          <li>Há fidelidade ou multa para sair?</li>
          <li>Consigo exportar a minha lista de clientes quando quiser?</li>
          <li>Quais integrações já funcionam hoje, e quais ainda estão em desenvolvimento?</li>
          <li>O WhatsApp é pela API oficial da Meta? Quem paga as mensagens?</li>
          <li>O dinheiro do Pix e do cartão cai direto na minha conta?</li>
          <li>Quem me atende num sábado à noite, e por qual canal?</li>
        </ol>
      ),
    },
    {
      id: "custo-total",
      title: "Compare o custo do ano inteiro",
      body: (
        <>
          <p>Mensalidade baixa com comissão pode sair mais cara que mensalidade alta sem comissão. Some doze meses de mensalidade, a implantação e o percentual sobre o que você vende.</p>
          <p>Exemplo com números redondos: R$ 99 por mês com 3% de comissão, numa loja que vende R$ 30 mil por mês no delivery, dá R$ 999 por mês. Um sistema de R$ 249 sem comissão custa R$ 249. A diferença é de R$ 9.000 em um ano.</p>
          <p>Se hoje a maior parte do seu delivery vem de aplicativo, faça também a conta do <Link href="/blog/cardapio-digital-sem-comissao">cardápio digital sem comissão</Link>.</p>
        </>
      ),
    },
    {
      id: "como-testar",
      title: "Como testar antes da noite cheia",
      body: (
        <>
          <p>Não estreie num sábado. Cadastre o cardápio, faça dez pedidos de mentira e inclua os casos chatos: troco, cliente que muda o endereço, pedido cancelado, meia pizza sem cebola. Coloque quem trabalha no balcão e na cozinha para mexer, não só o dono.</p>
          <p>Depois abra num dia fraco da semana, com o jeito antigo ainda à mão. Passe para o sistema novo por inteiro quando a equipe fechar dois turnos sem precisar de ajuda.</p>
        </>
      ),
    },
    {
      id: "o-fornum",
      title: "Onde o Fornum se encaixa",
      body: (
        <>
          <p>O Fornum é o nosso sistema, então leia esta parte sabendo disso. Ele tem cardápio próprio com meio a meio, borda e adicionais, quadro de pedidos, tela de cozinha, mesas, entrega por quilômetro, motoboys, caixa, financeiro e WhatsApp oficial.</p>
          <p>O preço de lançamento é de R$ {essencial.lancamento} por mês no Essencial e R$ {ia.lancamento} com atendente IA (até {CONVERSAS_IA} conversas por mês), para os {VAGAS} primeiros clientes e garantido por {GARANTIA}. Depois, R$ {essencial.cheio} e R$ {ia.cheio}. Não há comissão do Fornum por pedido.</p>
          <p>O que ainda não temos: as integrações com iFood, 99Food e Keeta não estão disponíveis. Se receber esses pedidos dentro do sistema é condição para você trocar agora, espere ou escolha outro.</p>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/vendas/quadro-960.webp" srcSet="/vendas/quadro-640.webp 640w, /vendas/quadro-960.webp 960w, /vendas/quadro-1366.webp 1366w" sizes="(max-width: 760px) 92vw, 720px" width={1366} height={768} loading="lazy" decoding="async" alt="Quadro de pedidos do Fornum com as colunas Em análise, Em preparo, Pronto e Em entrega" />
            <figcaption className="v-caption">Quadro de pedidos do Fornum, com dados fictícios</figcaption>
          </figure>
        </>
      ),
    },
  ],
  faq: [
    ["Quanto custa um sistema para pizzaria?", `Depende do modelo de cobrança. Some mensalidade, comissão, implantação e taxas de pagamento. No Fornum, o plano Essencial custa R$ ${essencial.cheio} por mês, com preço de lançamento de R$ ${essencial.lancamento}, sem comissão por pedido.`],
    ["Dá para trocar de sistema sem perder os clientes?", "Dá, se o sistema atual exportar a lista em planilha com nome e telefone. Exporte antes de cancelar o contrato antigo. Para mandar promoção, a pessoa precisa ter aceitado receber."],
    ["Preciso de computador na cozinha?", "Não necessariamente. Um tablet com a tela de cozinha ou uma impressora de comanda resolvem. O importante é o pedido chegar sem alguém copiar à mão."],
  ],
  sources: [],
  related: ["cardapio-digital-sem-comissao", "cmv-de-pizzaria-como-calcular", "whatsapp-api-oficial-para-restaurante"],
  cta: { title: "Faça as 9 perguntas para a gente", text: "Deixe seu WhatsApp e mostramos o Fornum com uma pizza meio a meio do seu cardápio." },
};
