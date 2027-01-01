import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal";
import "../legal.css";
import { SITE } from "@/lib/vendas";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: `${SITE}/privacidade` }, description: "Como o Fornum trata os dados de clientes, equipes, motoboys e fornecedores das lojas, inclusive na medição de anúncios." };

export default function Privacidade() {
  return (
    <LegalPage title="Política de privacidade" updated="30 de dezembro de 2026">
      <p>
        O Fornum é um sistema de pedidos, cardápio digital e gestão para pizzarias e restaurantes, desenvolvido e operado pela Ué Digital. Esta política explica quais dados
        pessoais o Fornum trata, para quê, com quem compartilha e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD).
      </p>

      <h2>1. Quem é responsável pelos dados</h2>
      <p>
        Cada loja que usa o Fornum (por exemplo, a pizzaria em que você fez o pedido) é a <strong>controladora</strong> dos dados dos seus clientes, motoboys e fornecedores:
        é ela quem decide como atender, entregar, divulgar e se comunicar com você. A Ué Digital atua como <strong>operadora</strong>: trata os dados em nome da loja, só para
        fazer o sistema funcionar.
      </p>
      <p>Para o cadastro das equipes das lojas (login no painel), para os contatos de quem tem interesse em contratar o Fornum e para a segurança do sistema, a Ué Digital é a controladora.</p>

      <h2>2. Quais dados tratamos</h2>
      <h3>Quem pede contato na página de vendas do Fornum</h3>
      <p>
        No formulário da página do Fornum, a Ué Digital recebe o nome e o WhatsApp e, se a pessoa informar, o e-mail, o nome do restaurante, a cidade, o sistema que usa hoje
        e a faixa de pedidos por mês, além da data do aceite e da origem da visita (link ou anúncio). A finalidade é o contato comercial sobre o Fornum, com base no
        consentimento (atualizado em 30/12/2026). Os dados são registrados no Fornum e no sistema de relacionamento com clientes (CRM) da Ué Digital. O endereço IP é usado
        por pouco tempo para barrar envios automáticos. Guardamos o contato enquanto durar a conversa comercial ou até você pedir a exclusão pelo e-mail do item 6. Se você
        aceitar os cookies nessa página, o Meta, o TikTok e o Google também são avisados de que houve um contato, sem os dados do formulário.
      </p>

      <h3>Clientes que pedem pelo cardápio, telefone ou balcão</h3>
      <ul>
        <li>Nome, sobrenome, WhatsApp e e-mail, informados no cadastro para fazer o pedido.</li>
        <li>Endereço de entrega e a distância até a loja, calculada pelo Google Maps.</li>
        <li>Itens, valores, forma de pagamento, horário e andamento de cada pedido.</li>
        <li>Se você aceitou receber promoções da loja, com a data e o texto que você aceitou.</li>
        <li>De onde você chegou ao cardápio (por exemplo, um link do WhatsApp, o Instagram ou um anúncio), gravado junto com o pedido.</li>
        <li>No pedido feito pelo cardápio: endereço IP e navegador do celular e a sua escolha no aviso de cookies.</li>
        <li>Se você aceitar os cookies: os identificadores de clique e os cookies de anúncios do Meta e do TikTok, gravados junto com o pedido.</li>
      </ul>
      <p>
        Nas lojas que ligam o cashback, o Fornum usa o seu WhatsApp (telefone) como identificação do saldo e guarda o saldo e o extrato: créditos, usos, estornos,
        vencimentos e ajustes feitos pela loja, com data, pedido, motivo e quem fez. A loja vê o saldo e o extrato na ficha do cliente. Quem informar o seu telefone no
        pagamento vê o saldo ligado a ele.
      </p>
      <p>
        Nas lojas que ligam a roleta de prêmios, o WhatsApp (telefone) informado para girar fica guardado com cada giro: a roleta usada, o prêmio sorteado, a data, a
        validade e o pedido em que o prêmio foi usado. O telefone serve para dar um giro por pessoa, saber se ela já é cliente e aplicar o prêmio no pagamento. A loja vê
        os resultados somados. Quem informar o seu telefone na roleta ou no pagamento vê o prêmio guardado nele.
      </p>
      <p>
        A loja também pode importar para o Fornum a própria base de clientes de outro sistema que usava, com nome, telefone e histórico de pedidos (quantidade, data do
        último pedido, classificação e produtos mais pedidos), inclusive o contato de quem só conversou com a loja e ainda não pediu. A loja também pode marcar clientes
        com etiquetas para organizar a base. Nem a importação nem a etiqueta dão aceite de promoção: quem foi importado só recebe promoções se aceitar num pedido pelo
        cardápio do Fornum.
      </p>
      <p>
        Nas lojas que vendem pelo iFood, os pedidos feitos lá chegam ao Fornum com o nome do cliente, o telefone mascarado do iFood (um 0800 com localizador), o
        endereço de entrega, os itens, os valores e a forma de pagamento, para a loja preparar e entregar. Esses clientes não entram no cadastro de clientes da loja
        nem na medição de anúncios. O tratamento dos dados dentro do aplicativo do iFood segue a política de privacidade do iFood.
      </p>
      <p>
        Nas lojas que vendem pela 99Food, os pedidos feitos lá chegam ao Fornum com o que a 99Food envia: o nome do cliente (às vezes ocultado por ela), o telefone,
        quando ela manda, o endereço de entrega com a localização, os itens e observações, os valores, os descontos, a forma de pagamento (inclusive o troco), o
        localizador e o pedido de talheres. Servem para a loja preparar e entregar. Esses clientes não entram no cadastro de clientes da loja nem na medição de
        anúncios. O código de entrega que o cliente informa ao motoboy da loja é conferido na própria 99Food. O tratamento dos dados dentro do aplicativo da 99Food
        segue a política de privacidade da 99Food.
      </p>
      <p>
        Os dados do cartão são digitados direto no formulário seguro do Mercado Pago. O Fornum não recebe nem guarda o número do cartão nem o código de segurança.
      </p>
      <h3>Conversas no WhatsApp da loja</h3>
      <p>Nas lojas que ligam o número ao Fornum pela API oficial do WhatsApp, a Meta é a operadora do canal: as mensagens passam pelos sistemas dela. O Fornum guarda:</p>
      <ul>
        <li>o seu número e o nome do seu perfil no WhatsApp (ou o nome salvo nos contatos do celular da loja);</li>
        <li>as mensagens trocadas com a loja, com horários e status (enviada, entregue, lida ou não entregue). De imagens, áudios, vídeos e documentos fica só a identificação e o tipo, não o arquivo;</li>
        <li>na conexão do número, os contatos do celular da loja e, se a loja autorizar, o histórico recente de conversas que a Meta enviar;</li>
        <li>se você pediu para não receber promoções, e quando.</li>
      </ul>
      <p>
        Os avisos do pedido (confirmado, saiu para entrega, pronto para retirada ou cancelado) fazem parte do atendimento do seu pedido. Promoções só vão para quem aceitou
        recebê-las. Para sair, responda <strong>SAIR</strong> (ou PARAR, ou CANCELAR) na conversa: as promoções param, o aceite é desligado e os avisos dos seus pedidos continuam.
      </p>
      <h3>Atendente automático no WhatsApp</h3>
      <p>
        A loja pode ligar um atendente automático no WhatsApp dela. Ele se identifica como automático, responde sobre a loja, o cardápio e os pedidos e passa a
        conversa para uma pessoa quando precisa. Para isso, o Fornum trata o seu número e nome no WhatsApp, as mensagens de texto da conversa, o endereço que você informar
        (para a taxa de entrega e para preencher a sacola do link) e, só para o seu próprio número, os últimos pedidos e a situação deles. As mensagens e esses dados são
        processados por um provedor de inteligência artificial (Anthropic), que atua como operador e só os usa para gerar a resposta. Áudios, fotos, localizações e
        documentos não são interpretados: o atendente avisa que vai chamar uma pessoa. Não envie dados de cartão na conversa: o pagamento é feito só pelo app ou na
        entrega, e números de cartão digitados por engano são apagados antes de a mensagem ser guardada.
      </p>
      <h3>Equipe da loja</h3>
      <ul>
        <li>E-mail, nome e nível de acesso (Administrador, Gerente ou Cozinha).</li>
        <li>Registro de acessos: data, hora, endereço IP e navegador de cada entrada no painel.</li>
        <li>Quem fez cada ação que precisa de registro: abrir e fechar o caixa, entradas e saídas de dinheiro, mudanças no cardápio e lançamento de pedidos.</li>
      </ul>
      <h3>Motoboys</h3>
      <ul>
        <li>Nome, WhatsApp, entregas feitas, conferência dos pedidos recebidos e acertos do turno.</li>
        <li>Localização do celular, só se o motoboy ligar e só durante o turno. Fica guardada apenas a última posição, que é apagada quando ele desliga.</li>
      </ul>
      <h3>Fornecedores da loja</h3>
      <ul>
        <li>Dados das notas fiscais de compra que a loja lança no Financeiro: razão social ou nome, CNPJ ou CPF, itens, valores e data da nota.</li>
      </ul>

      <h2>3. Para que usamos e com qual base legal</h2>
      <ul>
        <li><strong>Fazer e entregar o pedido</strong> (execução de contrato): preparar, cobrar, calcular a taxa, avisar o andamento e confirmar a entrega pelo código.</li>
        <li><strong>Cumprir obrigações legais</strong>: guardar registros de pedidos, pagamentos e notas fiscais e os registros de acesso exigidos pelo Marco Civil da Internet.</li>
        <li>
          <strong>Segurança e prevenção a fraudes</strong> (legítimo interesse): bloquear tentativas de invasão, conferir preços e distâncias no servidor, guardar o IP do
          pedido e manter o registro de acessos.
        </li>
        <li><strong>Promoções da loja</strong> (consentimento): só se você marcar a opção no cadastro. Você pode sair quando quiser, falando com a loja ou com a gente.</li>
        <li>
          <strong>Saber qual divulgação trouxe o pedido</strong> (legítimo interesse da loja): a origem do pedido (link, rede social ou anúncio) aparece para a loja num
          resumo por canal.
        </li>
        <li>
          <strong>Medir os anúncios da loja</strong> (consentimento): só se você aceitar os cookies no aviso que aparece no início do cardápio, e só nas lojas que ligam
          essa opção. O cardápio avisa o Meta (Facebook e Instagram), o TikTok
          e o Google de cada passo da compra (produto visto, sacola, pagamento e pedido concluído, com o valor, os itens e o código do pedido), para a loja saber qual
          anúncio trouxe a venda. Na compra concluída, o Meta e o TikTok também recebem do servidor o seu e-mail, telefone, nome e cidade em forma criptografada (hash,
          sem o dado aberto), o IP, o navegador e os identificadores de clique. Se você rejeitar os cookies, nada disso é enviado. Você pode mudar a escolha quando quiser (veja o item 7).
        </li>
      </ul>
      <p>
        O atendimento automático pelo WhatsApp usa como base a execução de contrato e os procedimentos que você pede antes dele (tirar dúvidas e montar o pedido). O
        histórico das conversas também serve à loja para conferir e melhorar o atendimento (legítimo interesse).
      </p>
      <p>Não vendemos dados pessoais. Os dados de medição não são usados pelo Fornum para nenhum outro fim.</p>

      <h2>4. Com quem compartilhamos</h2>
      <ul>
        <li><strong>A loja</strong> em que você pediu, e o motoboy que vai entregar (nome, endereço, itens e forma de pagamento do pedido).</li>
        <li><strong>iFood</strong>, só nas lojas que vendem por lá: o Fornum recebe os pedidos e devolve o andamento deles (aceito, pronto, saiu para entrega ou cancelado).</li>
        <li><strong>99Food</strong>, só nas lojas que vendem por lá: o Fornum recebe os pedidos, devolve o andamento deles e envia o código de entrega para conferência.</li>
        <li><strong>Mercado Pago</strong>, para processar Pix e cartão (nome, e-mail, telefone e valor do pedido).</li>
        <li><strong>Google</strong> (Maps e login com Google), para calcular a distância até o endereço e permitir a entrada no painel com a conta Google.</li>
        <li>
          <strong>WhatsApp (Meta)</strong>, quando a loja ou o motoboy fala com você por lá, quando você toca em um botão de WhatsApp do cardápio e, nas lojas conectadas pela
          API oficial, nos avisos do pedido, nas conversas (inclusive as respostas do atendente automático) e nas promoções que você aceitou. A Meta trata esses dados conforme a{" "}
          <a href="https://www.whatsapp.com/legal/business-data-processing-terms" target="_blank" rel="noreferrer">política dela para empresas</a>.
        </li>
        <li><strong>Anthropic</strong>, só nas lojas que ligam o atendente automático, como operador, para processar as mensagens e gerar as respostas.</li>
        <li>
          <strong>Meta, TikTok e Google</strong> (Tag Manager, Google Ads e Analytics), só se você aceitar os cookies e só nas lojas que ligam a medição de anúncios, como
          explicado no item 3. Ao receber
          esses dados, cada empresa também os trata conforme a própria política de privacidade: <a href="https://www.facebook.com/privacy/policy" target="_blank" rel="noreferrer">Meta</a>,{" "}
          <a href="https://www.tiktok.com/legal/page/row/privacy-policy/pt-BR" target="_blank" rel="noreferrer">TikTok</a> e{" "}
          <a href="https://policies.google.com/privacy?hl=pt-BR" target="_blank" rel="noreferrer">Google</a>.
        </li>
        <li>
          <strong>Supabase</strong> (banco de dados, login e guarda das chaves de integração, criptografadas), <strong>Vercel</strong> (hospedagem), <strong>Resend</strong> (e-mails de
          convite e de senha) e <strong>Cloudflare</strong> (verificação contra robôs).
        </li>
      </ul>
      <p>
        Alguns desses fornecedores guardam dados fora do Brasil. A transferência segue o artigo 33 da LGPD, com fornecedores que adotam padrões de proteção compatíveis.
      </p>

      <h2>5. Por quanto tempo guardamos</h2>
      <ul>
        <li>Pedidos, pagamentos e notas fiscais: pelo prazo exigido pelas leis fiscais e de defesa do consumidor.</li>
        <li>IP, navegador e cookies de anúncios gravados no pedido, e o registro dos envios ao Meta e ao TikTok: 90 dias.</li>
        <li>Conversas e registro de envios do WhatsApp no painel da loja: 12 meses, apagados automaticamente. O pedido de não receber promoções fica guardado para continuar valendo.</li>
        <li>Registros de acesso ao painel: no mínimo 6 meses, como exige o Marco Civil da Internet.</li>
        <li>Cadastro do cliente: enquanto a loja usar o Fornum, ou até você pedir a exclusão, quando não houver obrigação legal de guardar.</li>
        <li>
          Atendente automático: a cópia das conversas usada por ele e os registros de execução (mensagem recebida, consultas feitas e resposta) ficam por 90 dias; a sacola
          montada por link vale 24 horas e o registro dela, com o endereço quando houver, é apagado em 90 dias. Trechos que a loja salva como exemplo ou resposta típica
          ficam até ela apagar.
        </li>
        <li>Saldo e extrato de cashback: enquanto a loja usar o Fornum, ou até você pedir a exclusão. O crédito não usado vence no prazo informado pela loja.</li>
        <li>Giros da roleta e uso dos prêmios: enquanto a loja usar o Fornum, ou até você pedir a exclusão. O prêmio não usado vence no prazo mostrado no giro.</li>
        <li>Localização do motoboy: só a última posição, durante o turno; não é guardada como histórico.</li>
      </ul>

      <h2>6. Seus direitos</h2>
      <p>
        Pela LGPD, você pode confirmar se tratamos seus dados, acessar, corrigir, pedir a anonimização ou a exclusão, pedir a portabilidade, saber com quem compartilhamos,
        revogar o consentimento das promoções e dos cookies e se opor ao tratamento feito por legítimo interesse. Para isso, fale com a loja em que você pediu
        ou escreva para <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de
        Dados (ANPD).
      </p>

      <h2>7. Cookies e dados no seu navegador</h2>
      <p>
        No início do cardápio aparece um aviso de cookies, e você escolhe entre aceitar ou rejeitar. A escolha vale por 6 meses naquele navegador, e você pode mudar quando
        quiser pelo link Cookies, no fim do cardápio.
      </p>
      <p>Mesmo se você rejeitar, o Fornum guarda no seu navegador o necessário para funcionar:</p>
      <ul>
        <li>o login do painel, para a equipe da loja;</li>
        <li>no cardápio, a sacola, o seu cadastro, o último pedido e a sua escolha no aviso de cookies, para você não digitar tudo de novo;</li>
        <li>de onde você chegou ao cardápio, por até 30 dias, para a loja saber qual divulgação funcionou. Essa informação fica com a loja e não vai para outras empresas.</li>
      </ul>
      <p>
        Se você aceitar, o cardápio também carrega os cookies do Meta, do TikTok e do Google, que essas empresas usam para medir e mostrar anúncios, e guarda o identificador
        do clique no anúncio por até 30 dias. Se você rejeitar, esses cookies não são carregados e a compra não é enviada a essas empresas; o cardápio continua funcionando,
        mas as ofertas e os anúncios da loja ficam menos adequados a você. Você também pode bloquear ou apagar cookies no navegador.
      </p>

      <h2>8. Segurança</h2>
      <p>
        Acesso ao painel com senha forte, segunda etapa para o Administrador, verificação contra robôs, níveis de acesso por função, conexão criptografada e banco de dados
        fechado ao acesso público. Os tokens de integração das lojas (Meta e TikTok) ficam criptografados no Supabase e nunca aparecem na tela depois de salvos. E-mail,
        telefone e nome enviados para medição de anúncios saem em forma criptografada (hash). Nenhum sistema é 100% imune; se houver um incidente que possa trazer risco a
        você, a loja e a ANPD serão avisadas.
      </p>

      <h2>9. Crianças e adolescentes</h2>
      <p>O cadastro para pedir é para maiores de 18 anos.</p>

      <h2>10. Mudanças nesta política</h2>
      <p>
        Se esta política mudar, a data no topo muda junto. Mudanças importantes são avisadas no próprio sistema. Veja também os <Link href="/termos">termos de uso</Link>.
      </p>

      <h2>11. Contato do encarregado</h2>
      <p>
        Ué Digital, encarregado pelo tratamento de dados: <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>.
      </p>
    </LegalPage>
  );
}
