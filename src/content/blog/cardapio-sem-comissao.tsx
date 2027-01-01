import Link from "next/link";
import { PLANOS } from "@/lib/vendas";
import { CalculadoraComissao } from "./calculadoras";
import type { Post } from "./types";

const { essencial } = PLANOS;
const brl = (v: number) => `R$ ${v.toLocaleString("pt-BR")}`;
const linha = (vendas: number) => {
  const app = vendas * 0.155 + 150;
  const proprio = vendas * 0.035 + essencial.cheio;
  return [brl(vendas), brl(app), brl(proprio), brl(app - proprio)];
};

export const cardapioSemComissao: Post = {
  slug: "cardapio-digital-sem-comissao",
  title: "Cardápio digital sem comissão: quanto custa e quando compensa",
  seoTitle: "Cardápio digital sem comissão: quanto custa em 2027",
  description: "Compare o custo de vender pelo aplicativo de entrega e pelo cardápio próprio. Tabela por faturamento e calculadora para usar com as suas taxas.",
  category: "Delivery próprio",
  published: "2027-01-01",
  updated: "2027-01-01",
  minutes: 5,
  answer: "Um cardápio digital sem comissão cobra mensalidade fixa, e você paga à parte só a taxa do pagamento online. Com 12% de comissão, 3,5% de taxa de pagamento e R$ 150 de mensalidade, uma pizzaria que vende R$ 20 mil por mês no aplicativo deixa cerca de R$ 3.250 lá. Quanto mais pedidos de clientes que já são seus passam para o cardápio próprio, maior a economia.",
  sections: [
    {
      id: "quanto-custa-o-aplicativo",
      title: "Quanto custa vender pelo aplicativo",
      body: (
        <>
          <p>O custo do aplicativo tem três partes: a comissão sobre cada pedido, a taxa do pagamento feito no aplicativo e a mensalidade. As duas primeiras crescem junto com a venda.</p>
          <p>Um levantamento do Bling, de fevereiro de 2026, traz estes valores para o iFood: 12% de comissão no plano em que a loja entrega e 23% no plano em que o iFood entrega, mais 3,5% no pagamento online. A mensalidade citada fica entre R$ 130 e R$ 150 para quem vende acima de R$ 1.800 por mês.</p>
          <p>Outros sites publicam números diferentes, e a tabela do aplicativo pode mudar. Antes de fazer a sua conta, abra o extrato de repasses no portal do parceiro e use o que foi cobrado de verdade.</p>
        </>
      ),
    },
    {
      id: "quanto-custa-o-proprio",
      title: "Quanto custa o cardápio próprio",
      body: (
        <>
          <p>No cardápio próprio você paga a mensalidade do sistema e a tarifa de quem processa o Pix ou o cartão. Não há comissão por pedido. A entrega continua por sua conta, como já acontece no plano do aplicativo em que a loja entrega.</p>
          <p>A tabela usa 3,5% de taxa de pagamento nos dois lados, para a comparação ser justa, e a mensalidade normal do plano Essencial do Fornum, de R$ {essencial.cheio}. Na prática, o Pix costuma ter tarifa menor que o cartão.</p>
          <div className="b-tabela">
            <table>
              <caption>Custo mensal para o mesmo faturamento, sem contar a entrega. Aplicativo: 12% + 3,5% + R$ 150. Próprio: 3,5% + R$ {essencial.cheio}.</caption>
              <thead><tr><th scope="col">Vendas no mês</th><th scope="col">Aplicativo</th><th scope="col">Próprio</th><th scope="col">Diferença</th></tr></thead>
              <tbody>{[5000, 10000, 20000, 40000].map((v) => { const [a, ...r] = linha(v); return <tr key={v}><th scope="row">{a}</th>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>; })}</tbody>
            </table>
          </div>
        </>
      ),
    },
    {
      id: "calculadora",
      title: "Calcule com as suas taxas",
      body: (
        <>
          <p>Troque os valores pelos do seu extrato. Em vendas, coloque só a parte que você acredita que consegue levar para o canal próprio.</p>
          <CalculadoraComissao mensalidade={essencial.cheio} />
        </>
      ),
    },
    {
      id: "quando-nao-compensa",
      title: "Quando o aplicativo ainda vale a pena",
      body: (
        <>
          <p>O aplicativo mostra a sua loja para quem nunca ouviu falar dela. O cardápio próprio não faz isso sozinho: ele atende quem você leva até lá pela bio do Instagram, pelo WhatsApp, pelo Google e pelo panfleto na caixa.</p>
          <p>Por isso a conta não é de tudo ou nada. Trate a comissão como custo para conquistar um cliente novo. O que pesa é pagar de novo, toda semana, pelo cliente que já conhece a sua pizza e pediria direto se tivesse o link.</p>
          <p>Se você vende menos de R$ 2 mil por mês no delivery e ainda não tem clientes fixos, comece pelo aplicativo e vá montando a sua base.</p>
        </>
      ),
    },
    {
      id: "como-levar-o-cliente",
      title: "Como levar o cliente para o canal próprio",
      body: (
        <>
          <ol>
            <li>Coloque o link do cardápio na bio do Instagram, na resposta automática do WhatsApp e no seu Perfil da Empresa no Google.</li>
            <li>Imprima o QR Code nas mesas, no balcão e no seu material de divulgação. Confira as regras do contrato do aplicativo antes de colocar material dentro dos pedidos que vêm de lá.</li>
            <li>Dê um motivo para voltar, como cashback na segunda compra.</li>
            <li>Peça o aceite para mandar promoção. Sem ele, não mande.</li>
            <li>Meça por mês quantos pedidos vieram de cada canal.</li>
          </ol>
          <p>Para saber quanto cobrar na entrega feita pela sua equipe, veja <Link href="/blog/taxa-de-entrega-por-km">como calcular a taxa por quilômetro</Link>.</p>
        </>
      ),
    },
  ],
  faq: [
    ["Cardápio digital sem comissão é grátis?", "Não. Você paga uma mensalidade fixa e a tarifa do pagamento online. O que não existe é a cobrança de um percentual do sistema sobre cada pedido."],
    ["Preciso sair do iFood para ter cardápio próprio?", "Não. Os dois canais funcionam ao mesmo tempo. O aplicativo ajuda a trazer gente nova e o próprio atende quem já conhece a loja."],
    ["O Fornum cobra comissão por pedido?", `Não. O plano Essencial custa R$ ${essencial.cheio} por mês, com preço de lançamento de R$ ${essencial.lancamento}. As tarifas do Mercado Pago no pagamento online são cobradas à parte, por ele.`],
  ],
  sources: [{ label: "Bling: como precificar no iFood, com comissão e taxas (fevereiro de 2026)", url: "https://blog.bling.com.br/como-precificar-no-ifood/" }],
  related: ["sistema-para-pizzaria-como-escolher", "taxa-de-entrega-por-km", "cmv-de-pizzaria-como-calcular"],
  cta: { title: "Seu cardápio, sem comissão por pedido", text: `O Fornum junta cardápio próprio, pedidos, cozinha e entrega. Lançamento a partir de R$ ${essencial.lancamento} por mês.` },
};
