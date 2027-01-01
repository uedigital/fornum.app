// Links de divulgação da página principal: cada endereço abre a mesma página, já no recurso, e mostra
// imagem e título próprios quando alguém compartilha. Para criar outro: some uma linha aqui e rode scripts/og.mjs
// (o comando está lá). Preço e prazo aqui são texto: se mudarem em src/lib/vendas.ts, mude também e gere as imagens de novo

export type Chamada = {
  /** endereço: www.fornum.com.br/<slug> */
  slug: string;
  /** seção da página em que o link abre */
  secao: string;
  /** frase grande da imagem */
  frase: string;
  apoio: string;
  /** título e descrição que aparecem junto da imagem */
  titulo: string;
  descricao: string;
  /** captura em public/vendas; `topo` desce o recorte, em % da altura da imagem */
  foto: string;
  topo?: number;
  fundo: "terracota" | "cacau" | "claro";
};

/** Imagem de quem compartilha só www.fornum.com.br (título e descrição ficam em src/app/page.tsx). */
export const INICIO = {
  slug: "inicio",
  frase: "Cardápio próprio e gestão do seu restaurante, sem comissão por pedido",
  apoio: "Lançamento: a partir de R$ 149/mês para os 30 primeiros.",
  foto: "cardapio-celular-420",
  fundo: "terracota",
} as const;

export const CHAMADAS: Chamada[] = [
  {
    slug: "sem-comissao",
    secao: "cardapio",
    frase: "Quanto do seu pedido fica na comissão?",
    apoio: "No cardápio próprio do Fornum, a mensalidade é fixa.",
    titulo: "Cardápio próprio, sem comissão por pedido | Fornum",
    descricao: "O cliente pede no endereço da sua loja e paga com Pix, cartão ou na entrega. Mensalidade fixa, sem comissão do Fornum por pedido.",
    foto: "cardapio-celular-420",
    fundo: "cacau",
  },
  {
    slug: "atendente-ia",
    secao: "atendente",
    frase: "Sexta à noite. Quem responde o WhatsApp da loja?",
    apoio: "O atendente IA tira dúvidas e monta a sacola.",
    titulo: "Atendente IA no WhatsApp do restaurante | Fornum",
    descricao: "Tira dúvidas, monta a sacola e chama uma pessoa quando precisa. Você acompanha cada conversa no painel.",
    foto: "atendente-cel-640",
    fundo: "terracota",
  },
  {
    slug: "motoboy",
    secao: "entrega",
    frase: "Taxa de entrega certa, motoboy com a rota na mão",
    apoio: "Cobrança pela distância e código para confirmar.",
    titulo: "Taxa por distância e rota para o motoboy | Fornum",
    descricao: "A entrega é cobrada pela distância da rota, o motoboy recebe o link no celular e confirma com o código do cliente.",
    foto: "motoboy-640",
    fundo: "claro",
  },
  {
    slug: "garcom",
    secao: "garcom",
    frase: "O garçom lança na mesa. A cozinha já recebe.",
    apoio: "Modo garçom no celular, com meio a meio e borda.",
    titulo: "Modo garçom no celular | Fornum",
    descricao: "O garçom abre a mesa e lança o pedido ali mesmo. Cada rodada vai direto para a cozinha.",
    foto: "mesas-garcom-600",
    topo: 8,
    fundo: "terracota",
  },
  {
    slug: "lucro",
    secao: "financeiro",
    frase: "Vendeu bem. E o dinheiro, foi para onde?",
    apoio: "Caixa do turno e resultado do mês no mesmo lugar.",
    titulo: "Caixa e resultado do mês do restaurante | Fornum",
    descricao: "Abertura e fechamento de caixa, notas de compra, custo da mercadoria e taxas de pagamento na conta do mês.",
    foto: "caixa-cel-640",
    fundo: "cacau",
  },
  {
    slug: "lancamento",
    secao: "preco",
    frase: "R$ 149 por mês para os 30 primeiros restaurantes",
    apoio: "Preço garantido por 6 meses. Implantação grátis.",
    titulo: "Preço de lançamento: a partir de R$ 149 por mês | Fornum",
    descricao: "Para os 30 primeiros clientes, garantido por 6 meses. Cardápio, pedidos, cozinha, mesas e entrega, sem comissão por pedido.",
    foto: "cardapio-celular-420",
    fundo: "claro",
  },
];
