import Link from "next/link";
import { CONVERSAS_IA, PLANOS } from "@/lib/vendas";
import type { Post } from "./types";

export const whatsappApi: Post = {
  slug: "whatsapp-api-oficial-para-restaurante",
  title: "WhatsApp API oficial para restaurante: preço e como funciona",
  seoTitle: "WhatsApp API oficial para restaurante: preço em 2027",
  description: "Quanto a Meta cobra por mensagem no Brasil, o que é grátis, quando pedir o aceite do cliente e a conta do mês para uma pizzaria com 600 pedidos.",
  category: "WhatsApp",
  published: "2027-01-01",
  updated: "2027-01-01",
  minutes: 5,
  answer: "Na API oficial, o restaurante paga à Meta por mensagem entregue. No Brasil, desde outubro de 2026, a resposta de atendimento e o aviso de pedido custam cerca de R$ 0,035 cada, e a promoção, cerca de R$ 0,32. As primeiras 1.000 mensagens de atendimento do mês, por número, são grátis.",
  sections: [
    {
      id: "o-que-e",
      title: "O que é a API oficial do WhatsApp",
      body: (
        <>
          <p>É o canal da Meta para empresas ligarem um sistema ao WhatsApp. Com ela, o aviso de pedido confirmado sai sozinho, várias pessoas atendem pelo mesmo painel e um atendente automático pode responder.</p>
          <p>O aplicativo WhatsApp Business, gratuito, continua bom para quem responde à mão num celular. Já as ferramentas não oficiais, que imitam o WhatsApp Web para disparar mensagens, contrariam as regras do WhatsApp e podem levar ao bloqueio do número.</p>
        </>
      ),
    },
    {
      id: "quanto-custa",
      title: "Quanto custa cada tipo de mensagem",
      body: (
        <>
          <p>A Meta separa as mensagens por tipo e só cobra as que foram entregues. O que o cliente manda para você nunca é cobrado.</p>
          <div className="b-tabela">
            <table>
              <caption>Valores aproximados por mensagem no Brasil, vigentes desde 1º de outubro de 2026. Confira a tabela da Meta antes de orçar.</caption>
              <thead><tr><th scope="col">Tipo</th><th scope="col">Exemplo</th><th scope="col">Preço</th></tr></thead>
              <tbody>
                <tr><th scope="row">Atendimento</th><td>Resposta a uma dúvida do cliente</td><td>R$ 0,035, depois das 1.000 grátis por mês</td></tr>
                <tr><th scope="row">Utilidade</th><td>Pedido confirmado, saiu para entrega</td><td>R$ 0,035</td></tr>
                <tr><th scope="row">Marketing</th><td>Promoção de terça-feira</td><td>R$ 0,3217</td></tr>
              </tbody>
            </table>
          </div>
          <p>As 1.000 grátis valem só para atendimento, por número, e não acumulam para o mês seguinte. Quando o cliente chega por um anúncio que abre o WhatsApp e você responde, as mensagens ficam sem custo por até 7 dias, com exceção do agente de IA da própria Meta.</p>
        </>
      ),
    },
    {
      id: "exemplo",
      title: "Exemplo: a conta de uma pizzaria com 600 pedidos",
      body: (
        <>
          <p>Suponha 600 pedidos no mês, com dois avisos cada (confirmado e saiu para entrega), 1.500 respostas de atendimento e uma promoção para 400 clientes que aceitaram receber.</p>
          <ul>
            <li>Avisos: 1.200 x R$ 0,035 = R$ 42,00</li>
            <li>Atendimento: 1.500 menos 1.000 grátis = 500 x R$ 0,035 = R$ 17,50</li>
            <li>Promoção: 400 x R$ 0,3217 = R$ 128,68</li>
          </ul>
          <p>Total: R$ 188,18 pagos à Meta. A promoção sozinha responde por dois terços do valor, então vale escolher bem para quem mandar.</p>
        </>
      ),
    },
    {
      id: "regra-das-24-horas",
      title: "A regra das 24 horas e o aceite do cliente",
      body: (
        <>
          <p>Quando o cliente escreve, abre uma janela de 24 horas em que você responde com texto livre. Cada nova mensagem dele reinicia a contagem. Fora da janela, só saem modelos de mensagem aprovados pela Meta.</p>
          <p>A Meta exige que a pessoa tenha aceitado receber mensagens da sua empresa. Pedir uma pizza não é aceitar promoção. Tenha uma caixa de aceite separada no cadastro, guarde a data e respeite quem pedir para sair.</p>
        </>
      ),
    },
    {
      id: "no-fornum",
      title: "Como funciona no Fornum",
      body: (
        <>
          <p>O número da loja continua no aplicativo WhatsApp Business do celular e passa a funcionar também pela API. Os avisos do pedido, as conversas e as campanhas ficam no painel. As mensagens são pagas direto à Meta, sem acréscimo nosso.</p>
          <p>No plano com atendente IA (R$ {PLANOS.ia.cheio} por mês, lançamento a R$ {PLANOS.ia.lancamento}), até {CONVERSAS_IA} conversas por mês são atendidas automaticamente: o atendente tira dúvidas, monta a sacola e chama uma pessoa quando precisa.</p>
          <p>Se você ainda está comparando opções, veja <Link href="/blog/sistema-para-pizzaria-como-escolher">o que perguntar antes de assinar um sistema</Link>.</p>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/vendas/atendente-800.webp" srcSet="/vendas/atendente-800.webp 800w, /vendas/atendente-1200.webp 1200w" sizes="(max-width: 760px) 92vw, 720px" width={1200} height={868} loading="lazy" decoding="async" alt="Painel do atendente IA do Fornum com uma conversa sobre entrega, taxa e pagamento por Pix" />
            <figcaption className="v-caption">Painel do atendente do Fornum, com uma conversa fictícia</figcaption>
          </figure>
        </>
      ),
    },
  ],
  faq: [
    ["A API oficial do WhatsApp é paga?", "Sim. A Meta cobra por mensagem entregue, conforme o tipo. As primeiras 1.000 mensagens de atendimento por número, a cada mês, são grátis. O sistema que usa a API costuma cobrar a mensalidade dele à parte."],
    ["Posso usar o mesmo número que já tenho?", "No Fornum, sim. O número continua no aplicativo WhatsApp Business e passa a funcionar também pela API oficial."],
    ["Posso mandar promoção para todos os meus contatos?", "Não. Só para quem aceitou receber mensagens da sua loja. Mandar sem aceite contraria as regras da Meta e expõe você a reclamações pela Lei Geral de Proteção de Dados (LGPD)."],
  ],
  sources: [
    { label: "Meta: preços da Plataforma do WhatsApp Business", url: "https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing" },
    { label: "Meta: cobrança de mensagens de atendimento e utilidade a partir de outubro de 2026", url: "https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages/" },
    { label: "WhatsApp Business: calculadora oficial de preços, Brasil em reais", url: "https://whatsappbusiness.com/pt-br/products/platform-pricing/" },
  ],
  related: ["sistema-para-pizzaria-como-escolher", "cardapio-digital-sem-comissao", "taxa-de-entrega-por-km"],
  cta: { title: "WhatsApp oficial ligado aos seus pedidos", text: "Avisos do pedido, conversas e campanhas no mesmo painel. Deixe seu contato e mostramos funcionando." },
};
