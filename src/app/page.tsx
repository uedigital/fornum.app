import Link from "next/link";
import { FornumSymbol, Wordmark } from "@/components/brand";
import "./home.css";

const store = [
  { href: "/loja/pedidos", title: "Pedidos", text: "Kanban do turno com o WhatsApp ao lado. Arraste os pedidos entre as colunas, para frente ou para trás." },
  { href: "/loja/mesas", title: "Mesas", text: "Consumo no salão, para lojas com mesas (desligado na Hugo’s). Liga em Configurações: começa com 100, até 999." },
  { href: "/cozinha", title: "Cozinha (KDS)", text: "Tela do tablet da cozinha no lugar da impressora. Abra junto com Pedidos em outra aba para ver os dois ligados." },
  { href: "/loja/entrega", title: "Entrega", text: "Faixas de 1 km com taxa do cliente, repasse do motoboy e saldo da loja. Teste um endereço." },
  { href: "/loja/motoboys", title: "Motoboys", text: "Fechamento do turno, onde cada motoboy está e o link pessoal de cada um." },
  { href: "/loja/cardapio", title: "Cardápio", text: "Categorias, produtos, combos montáveis e as regras da pizza: sabores por pizza e bordas recheadas." },
  { href: "/loja/clientes", title: "Clientes", text: "Quem pede, quanto e quando, com os sumidos e os novos contatos." },
  { href: "/loja/caixa", title: "Caixa", text: "Entradas e saídas do dia: vendas dos pedidos, troco, sangria e pagamentos. É o que o Gerente vê do dinheiro." },
  { href: "/loja/financeiro", title: "Financeiro", text: "Notas fiscais por categoria e o resultado do mês." },
  { href: "/loja/integracoes", title: "Integrações", text: "iFood, pixels, Tag Manager, catálogo, links e Google, com o passo a passo de cada um." },
  { href: "/loja/configuracoes", title: "Configurações", text: "Formas de atendimento, quantidade de mesas e se a loja cobra taxa de serviço." },
];

const customer = [
  { href: "/c/hugos-pizza", title: "Cardápio", text: "Escolha, meia a meia, endereço com taxa pela rota e sacola." },
  { href: "/c/hugos-pizza/pagamento", title: "Pagamento", text: "Pix e crédito pelo Mercado Pago, ou maquininha e dinheiro na entrega." },
  { href: "/c/hugos-pizza/pix", title: "Pix", text: "QR code e copia e cola com prazo de 15 minutos." },
  { href: "/c/hugos-pizza/pedido/F-5012", title: "Pedido confirmado", text: "Acompanhamento do pedido depois de pago, com o código de entrega." },
  { href: "/m/felipe-k7q2", title: "App do motoboy", text: "Link pessoal: entregas em rota, rota no Google Maps, o que cobrar e finalização com o código do cliente." },
];

const states = [
  { href: "/loja/pedidos?estado=vazio", label: "Pedidos sem nenhum pedido" },
  { href: "/loja/pedidos?whatsapp=api", label: "Pedidos com a API oficial do WhatsApp (fase futura)" },
  { href: "/loja/pedidos?whatsapp=api&estado=erro", label: "WhatsApp da loja desconectado" },
  { href: "/loja/motoboys?estado=vazio", label: "Turno sem motoboys" },
  { href: "/loja/clientes?estado=vazio", label: "Loja sem clientes" },
  { href: "/c/hugos-pizza/pagamento?estado=erro", label: "Mercado Pago fora do ar" },
  { href: "/c/hugos-pizza/pagamento?estado=recusado", label: "Cartão recusado" },
  { href: "/c/hugos-pizza/pix?estado=vencido", label: "Pix vencido" },
];

export default function Home() {
  return (
    <main className="home">
      <header className="home-head">
        <span className="brand">
          <FornumSymbol size={44} />
          <Wordmark size={34} />
        </span>
        <p>Protótipo navegável do Fornum com os dados de exemplo da Hugo’s Pizza. Nada aqui é salvo nem cobra de verdade.</p>
      </header>

      <section aria-labelledby="h-loja">
        <h2 id="h-loja">Telas da loja <span>no computador</span></h2>
        <ul className="home-grid">
          {store.map((s) => (
            <li key={s.href}>
              <Link href={s.href}><strong>{s.title}</strong><span>{s.text}</span></Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="h-cli">
        <h2 id="h-cli">Telas do cliente <span>no celular</span></h2>
        <ul className="home-grid">
          {customer.map((s) => (
            <li key={s.href}>
              <Link href={s.href}><strong>{s.title}</strong><span>{s.text}</span></Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="h-est">
        <h2 id="h-est">Estados de erro e vazio</h2>
        <ul className="home-states">
          {states.map((s) => (
            <li key={s.href}><Link href={s.href}>{s.label}</Link></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
