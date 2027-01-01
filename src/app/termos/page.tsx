import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal";
import "../legal.css";
import { SITE } from "@/lib/vendas";

export const metadata: Metadata = { title: "Termos de uso", alternates: { canonical: `${SITE}/termos` }, description: "Regras de uso do cardápio digital e do painel do Fornum." };

export default function Termos() {
  return (
    <LegalPage title="Termos de uso">
      <p>
        Estes termos valem para quem usa o Fornum: clientes que pedem pelo cardápio digital, equipes das lojas que usam o painel e motoboys que usam o link de entregas. O Fornum
        é desenvolvido e operado pela Ué Digital. Ao usar o sistema, você concorda com estes termos e com a <Link href="/privacidade">política de privacidade</Link>.
      </p>

      <h2>1. O que o Fornum é</h2>
      <p>
        Um sistema que liga o cardápio da loja aos pedidos, à cozinha, às entregas e ao caixa. O Fornum não vende, prepara nem entrega produtos: quem vende é a loja. Preço,
        disponibilidade, tempo de preparo, área e taxa de entrega, nota fiscal, trocas e devoluções são de responsabilidade da loja, nos termos do Código de Defesa do
        Consumidor.
      </p>

      <h2>2. Para quem pede</h2>
      <ul>
        <li>Para fazer o pedido, você informa nome, sobrenome, WhatsApp e e-mail verdadeiros. O cadastro é para maiores de 18 anos.</li>
        <li>O preço de cada item e a taxa de entrega são conferidos pelo sistema no momento do pedido, com o cardápio e a tabela de entrega da loja. Vale o total mostrado no pagamento.</li>
        <li>A taxa é calculada pela distância da rota, da loja até o endereço informado. Endereços incompletos ou fora da área podem ser recusados.</li>
        <li>Com a loja fechada, o pedido só é aceito se a loja trabalhar com pedidos agendados; ele entra na abertura ou no horário escolhido.</li>
        <li>Na entrega, o motoboy pede o código de 4 números (os últimos do seu WhatsApp) para confirmar que o pedido chegou a você. Não passe o código antes de receber.</li>
        <li>Pagamentos online (Pix e cartão de crédito) são processados pelo Mercado Pago, com as regras dele. Cancelamentos e estornos são combinados com a loja.</li>
      </ul>

      <h2>3. Para as equipes das lojas</h2>
      <ul>
        <li>Cada pessoa usa o próprio acesso, criado por convite do Administrador da loja. Não compartilhe senha.</li>
        <li>O Administrador define quem é Administrador, Gerente ou Cozinha e responde pelos acessos que concede.</li>
        <li>Os movimentos de caixa, acertos e cancelamentos ficam registrados com quem fez e quando.</li>
        <li>A loja é responsável pelas informações que cadastra: cardápio, preços, horários, endereço, taxas e dados dos motoboys.</li>
      </ul>

      <h2>4. Para os motoboys</h2>
      <ul>
        <li>O link de entregas é pessoal. Se ele for compartilhado ou perdido, peça à loja para trocar.</li>
        <li>A conferência dos pedidos antes de sair e a finalização pelo código ficam registradas.</li>
      </ul>

      <h2>5. Uso proibido</h2>
      <p>
        Não é permitido tentar acessar áreas sem permissão, alterar preços ou distâncias enviados ao sistema, fazer pedidos falsos, usar robôs ou sobrecarregar o serviço. Contas e
        links usados assim podem ser bloqueados.
      </p>

      <h2>6. Disponibilidade</h2>
      <p>
        Trabalhamos para o Fornum ficar no ar o tempo todo, mas podem ocorrer interrupções por manutenção ou falhas de fornecedores (internet, hospedagem, Google, Mercado Pago).
        Quando isso acontecer, a loja pode continuar atendendo pelos seus outros canais.
      </p>

      <h2>7. Responsabilidade</h2>
      <p>
        A Ué Digital responde pelo funcionamento do sistema, nos limites da lei. Não responde pelos produtos, pelo atendimento nem pela entrega feitos pela loja, nem por danos
        causados por informações erradas cadastradas pela loja ou pelo cliente.
      </p>

      <h2>8. Mudanças nos termos</h2>
      <p>Se estes termos mudarem, a data no topo muda junto. Mudanças importantes são avisadas no próprio sistema.</p>

      <h2>9. Lei e contato</h2>
      <p>
        Estes termos seguem a lei brasileira. Para clientes, vale o foro do seu domicílio, como prevê o Código de Defesa do Consumidor. Dúvidas:{" "}
        <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>.
      </p>
    </LegalPage>
  );
}
