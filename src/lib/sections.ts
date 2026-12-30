// Áreas do painel, na ordem do menu. Usado pelo cabeçalho e pela tela inicial.
import { canOpen, type Role } from "@/lib/roles";

const sections = [
  { href: "/loja/pedidos", label: "Pedidos", text: "Quadro dos pedidos do dia, do cardápio, telefone, balcão e iFood." },
  { href: "/loja/mesas", label: "Mesas", text: "Consumo no salão: abrir mesa, lançar itens e fechar a conta." },
  { href: "/cozinha", label: "Cozinha", text: "O que preparar agora, na tela do tablet da cozinha." },
  { href: "/loja/entrega", label: "Entrega", text: "Taxas por distância, repasse do motoboy e teste de endereço." },
  { href: "/loja/motoboys", label: "Motoboys", text: "Fechamento do turno, onde cada um está e o link pessoal." },
  { href: "/loja/cardapio", label: "Cardápio", text: "Categorias, produtos, combos e regras da pizza." },
  { href: "/loja/clientes", label: "Clientes", text: "Quem pede, quanto e quando, com os novos e os sumidos." },
  { href: "/loja/atendente", label: "Atendente", text: "Atendimento automático no WhatsApp, respostas típicas e histórico." },
  { href: "/loja/caixa", label: "Caixa", text: "Entradas e saídas do turno e a contagem da gaveta." },
  { href: "/loja/financeiro", label: "Financeiro", text: "Notas fiscais, custos e o resultado do mês." },
  { href: "/loja/integracoes", label: "Integrações", text: "iFood, pixels, catálogo, links e Google." },
  { href: "/loja/configuracoes", label: "Configurações", text: "Horários, endereço, formas de atendimento e equipe." },
] as const;

/** O que o nível abre; Mesas só com o consumo no salão ligado. */
export const sectionsFor = (role: Role, dining: boolean) =>
  sections.filter((s) => (s.href !== "/loja/mesas" || dining) && canOpen(role, s.href));
