// Tipos do domínio. Seguem o modelo de dados do blueprint (doc "Fornum.App"):
// cada registro tem tenant_id, dinheiro em centavos (inteiro) e o pedido guarda
// preço, taxa, repasse e km do momento da venda.
// Quando o Supabase entrar, as tabelas usam estes mesmos campos.

export type Cents = number;

export interface Store {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  city: string;
  tagline: string;
  address: string;
  whatsapp: string;
  /** Cor da pizzaria no cardápio do cliente (tweak por loja). */
  accent: string;
  isOpen: boolean;
  /** UF da loja, vai para o Mercado Pago (config.location.state_id). */
  state: string;
  /** Nome que aparece na fatura do cartão do cliente. */
  statementName: string;
}

/** Tabela distance_bands: uma faixa por km de rota da loja até o cliente. */
export interface DistanceBand {
  id: string;
  upToKm: number;
  etaMin: number;
  customerFeeCents: Cents;
  courierPayoutCents: Cents;
}

export interface DeliverySettings {
  maxRadiusKm: number;
  minOrderCents: Cents;
  /** null = entrega grátis desligada */
  freeAboveCents: Cents | null;
}

export interface Category {
  id: string;
  name: string;
  short: string;
  position: number;
  /** escondida do cardápio do cliente (padrão: aparece) */
  visible?: boolean;
  /** só aparece nestes dias e horários (ex.: almoço de segunda a sexta); null = o tempo todo */
  window?: CategoryWindow | null;
}

export interface CategoryWindow {
  /** 0 = domingo … 6 = sábado */
  days: number[];
  /** "HH:MM" */
  from: string;
  /** "HH:MM"; menor que `from` passa da meia-noite */
  to: string;
}

/** Borda recheada: cada loja liga, desliga, cria ou remove as suas. */
export interface Crust {
  id: string;
  name: string;
  priceCents: Cents;
  active: boolean;
}

/** Regras da pizza da loja (tabela pizza_rules). Valem para todas as pizzas e para as pizzas dos combos. */
export interface PizzaRules {
  /** quantos sabores cabem numa pizza (1 = só inteira, 2 = meia a meia, 3, 4) */
  maxFlavors: number;
  /** como cobra a pizza de vários sabores */
  pricing: "mais_cara" | "media";
  crusts: Crust[];
}

/** Combo: o cliente monta as pizzas e escolhe as bebidas dentro do que a loja liberou. */
/** Sabor que o cliente pode escolher dentro de um combo, com acréscimo opcional (ex.: Das Calábrias +R$ 4). */
export interface ComboFlavorOption {
  id: string;
  name: string;
  extraCents: Cents;
}

export interface ComboRule {
  /** quantas pizzas o cliente escolhe */
  pizzas: number;
  flavorOptions: ComboFlavorOption[];
  /** quantos refris o cliente escolhe (incluídos no preço) */
  drinks: number;
  drinkOptions: string[];
  /** itens que já vêm definidos, sem escolha (ex.: Combo do Gaúcho) */
  fixed?: string[];
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  priceCents: Cents;
  promoPriceCents: Cents | null;
  available: boolean;
  isPizza: boolean;
  /** só para produtos da categoria de combos */
  combo?: ComboRule;
  /** grupos de adicionais que aparecem neste produto (refri, topping, molho…) */
  complementGroupIds: string[];
  /** foto do produto (enviada no painel, servida em /api/foto/...) */
  imageUrl?: string | null;
  /** código do link curto (minha-loja.fornum.com.br/<link>), criado uma vez e mantido */
  link?: string;
}

export interface ComplementGroup {
  id: string;
  name: string;
  /** máximo de opções que o cliente marca */
  max: number;
  options: { id: string; name: string; priceCents: Cents }[];
}

export type OrderStatus =
  | "analise"
  | "preparo"
  | "pronto"
  | "entrega"
  | "finalizado"
  | "cancelado";

/** mesa = consumo no salão, lançado pelo garçom na comanda da mesa */
export type OrderType = "delivery" | "retirada" | "mesa";

/** Online pelo Mercado Pago: só Pix e crédito (débito online fora, decisão de 26/12). Na entrega: maquininha (crédito ou débito) ou dinheiro. */
export type PaymentMethod = "pix" | "credito" | "maquininha" | "dinheiro";

export interface Payment {
  /** ifood/99food = já resolvido pelo app (pago lá ou recebido pelo entregador deles) */
  method: PaymentMethod | "ifood" | "99food";
  /** online = Mercado Pago; na_entrega = maquininha ou dinheiro */
  channel: "online" | "na_entrega";
  status: "aprovado" | "pendente" | "recusado" | "na_entrega";
  /** só maquininha */
  cardOnDelivery?: "credito" | "debito";
  /** só dinheiro */
  changeForCents?: Cents;
}

export type IfoodAction = "confirm" | "readyToPickup" | "dispatch" | "cancel";

/**
 * Dados do pedido de app de delivery guardados junto com o pedido (orders.external).
 * Nasceu no iFood; a 99Food usa o mesmo formato com `app` preenchido. "IFOOD" (deliveredBy, ifoodCents) = a plataforma.
 */
export interface IfoodInfo {
  app?: "99food";
  /** 99Food: o app pediu o cancelamento e espera a loja aceitar ou recusar */
  cancelRequest?: boolean;
  /** 99Food: "sim"/"não" para talheres */
  cutlery?: string | null;
  displayId: string;
  orderType: string;
  /** quem leva: entregador do iFood ou motoboy da loja (null = retirada ou consumo no local) */
  deliveredBy: "IFOOD" | "MERCHANT" | null;
  pickupCode: string | null;
  /** localizador para ligar no 0800 do iFood */
  localizer: string | null;
  notes: string | null;
  payment: { prepaidCents: Cents; pendingCents: Cents; methods: { method: string; type: string; valueCents: Cents; changeForCents: Cents | null; brand: string | null }[] };
  benefits: { totalCents: Cents; ifoodCents: Cents; merchantCents: Cents };
  totals: { subTotalCents: Cents; deliveryFeeCents: Cents; benefitsCents: Cents; additionalFeesCents: Cents; orderAmountCents: Cents };
  /** ação mandada ao iFood, esperando o evento que confirma */
  waiting: { action: IfoodAction; at: number } | null;
  /** aviso para a loja (cancelamento recusado, cliente pediu cancelamento...) */
  notice: string | null;
  cancelReason: string | null;
  /** motoboy escolhido ao pedir o despacho */
  courierId: string | null;
  /** aviso de pronto (readyToPickup): envio em andamento, tentativas e se falhou */
  ready?: IfoodReady | null;
  /** pedido agendado: quando o iFood manda começar o preparo (ISO) */
  prepStartAt?: string | null;
  /** quando o Fornum marca pronto sozinho (ISO, relógio do servidor). Calculado na leitura, não gravado. */
  autoReadyAt?: string | null;
  /** chegou o CON: o pedido foi concluído no iFood */
  concluded?: boolean;
  /** preso em Em entrega: a loja pode finalizar só no Fornum. Calculado na leitura, não gravado. */
  canFinish?: boolean;
}

export interface IfoodReady {
  /** última tentativa (ms, relógio do servidor) */
  at: number;
  sending: boolean;
  tries: number;
  failed: boolean;
}

export interface OrderItem {
  qty: number;
  name: string;
  unitCents: Cents;
  note?: string;
  /** comanda de mesa: sabores, borda e adicionais, e quanto cada um pesa no preço */
  detail?: string;
  parts?: { label: string; cents: Cents }[];
  /** item do iFood sem par no cardápio do Fornum (cardápios podem ser diferentes): só fica fora do custo por produto */
  unlinked?: boolean;
  /** bebida não vai para a tela da cozinha: sai pelo balcão */
  drink?: boolean;
}

export interface Order {
  id: string;
  code: string;
  /** de onde veio: cardápio próprio ou marketplace (integração depois que o MVP estiver redondo) */
  channel?: "proprio" | "ifood" | "99food";
  /** quem lançou: o cliente pelo cardápio ou a equipe (balcão, telefone) */
  origin?: "cardapio" | "telefone" | "balcao" | "mesa" | "ifood" | "99food";
  /** só pedido de app de delivery (iFood ou 99Food) */
  ifood?: IfoodInfo;
  status: OrderStatus;
  type: OrderType;
  customerId: string;
  customerName: string;
  /** telefone do pedido (no iFood, o 0800 com localizador) */
  customerPhone?: string;
  /** só consumo local */
  tableNumber?: number;
  /** endereço de entrega copiado no momento do pedido */
  address: string | null;
  items: OrderItem[];
  /** cópia do momento da venda */
  distanceKm: number | null;
  deliveryFeeCents: Cents;
  courierPayoutCents: Cents;
  courierId: string | null;
  totalCents: Cents;
  /** saldo de cashback usado como desconto */
  cashbackCents?: Cents;
  /** desconto do prêmio da roleta */
  prizeCents?: Cents;
  prizeLabel?: string;
  payment: Payment;
  /** minutos do turno (0 = abertura) */
  createdAt: number;
  /** minutos previstos até entregar ou ficar pronto */
  promisedMin: number;
  /** pedido feito com a loja fechada: início do horário agendado (ISO) */
  scheduledFor?: string | null;
  customerNotified?: boolean;
}

export interface SavedAddress {
  text: string;
  /** distância da rota até a loja, do Google Maps (cache por endereço) */
  km: number;
  /** de onde veio: digitado no cardápio, na conversa ou pela loja */
  source: "cardapio" | "conversa" | "loja";
}

export type CustomerSegment = "recorrente" | "primeiro" | "sumido" | "novo_contato" | "importado";

export interface Customer {
  id: string;
  name: string;
  /** mascarado na tela; telefone do WhatsApp é a chave do cliente */
  phone: string;
  orders: number;
  lastOrder: string | null;
  avgTicketCents: Cents;
  totalCents: Cents;
  segment: CustomerSegment;
  since?: string;
  addresses: SavedAddress[];
  notes?: string;
  /** false = só existe pela conversa do WhatsApp, ainda sem cadastro salvo */
  registered: boolean;
  email?: string;
  /** de onde veio o cadastro */
  source?: "cardapio" | "whatsapp" | "loja" | "brendi" | "planilha";
  tags?: string[];
  /** histórico de antes do Fornum, vindo de importação; não conta nos pedidos do Fornum */
  before?: { orders: number | null; lastOrder: string | null; segment: string | null; products: string | null };
  /** aceitou receber promoções da loja (LGPD: só com aceite explícito) */
  marketingOptIn: boolean;
  /** quando aceitou e o texto que leu, para comprovar o consentimento */
  optInAt?: string;
  optInText?: string;
}

/** O que o cliente informa no cadastro do cardápio. */
export interface CustomerSignup {
  firstName: string;
  lastName: string;
  /** só números, com DDD */
  phone: string;
  email: string;
  marketingOptIn: boolean;
}

export type ContactKind = "cliente" | "novo_contato" | "fornecedor";

export interface WaMessage {
  from: "in" | "out" | "auto";
  text: string;
  time: string;
}

/** Tabela wa_threads */
export interface WaThread {
  id: string;
  customerId: string | null;
  /** nome que a pessoa usa no WhatsApp (vem da API junto com a mensagem) */
  name: string;
  /** telefone do WhatsApp, vem junto com a primeira mensagem */
  phone: string;
  kind: ContactKind;
  kindLabel: string;
  info: string;
  orderCode: string | null;
  unread: number;
  messages: WaMessage[];
}

export interface Courier {
  id: string;
  name: string;
  /** WhatsApp do motoboy, para o resumo de cada saída */
  phone: string;
  /** link pessoal do motoboy (fornum.app/m/<token>), sem senha, revogável pela loja */
  token: string;
  /** sobrescreve a regra da loja quando preenchido */
  dailyCents?: Cents;
  minimumCents?: Cents;
}

/** Última posição enviada pelo app do motoboy (tabela courier_locations: só durante o turno, com consentimento). */
export interface CourierLocation {
  courierId: string;
  lat: number;
  lng: number;
  /** minutos desde o último envio */
  minutesAgo: number;
  status: "em_rota" | "na_loja" | "sem_sinal";
  orderCode?: string;
  kmFromStore: number;
}

/** Formas de atendimento da loja e salão (store_settings, chave "dining"). */
export interface DiningSettings {
  /** ao menos um dos dois fica ligado */
  delivery: boolean;
  pickup: boolean;
  /** consumo local ligado? Cada loja decide; quem não tem salão deixa desligado. */
  enabled: boolean;
  /** mesas numeradas de 1 até este número: começa em 100, mínimo 1, máximo 999 */
  tables: number;
  serviceFeeOn: boolean;
  serviceFeePct: number;
}

export interface TableRound {
  orderCode: string;
  items: OrderItem[];
  status: "cozinha" | "pronto" | "servido";
  at: string;
}

/** Comanda aberta de uma mesa (tabela table_tabs). */
export interface TableSession {
  id: string;
  table: number;
  openedAt: string;
  guests: number;
  rounds: TableRound[];
  billRequested: boolean;
}

/** Tabela courier_pay_rules */
export interface CourierPayRule {
  dailyCents: Cents;
  minimumCents: Cents;
}

export interface ShiftCourier {
  courierId: string;
  deliveries: { orderCode: string; payoutCents: Cents }[];
  cashReceivedCents: Cents;
  settled: boolean;
}

export interface Shift {
  id: string;
  label: string;
  openedAt: string;
  couriers: ShiftCourier[];
}

/** Tabela expense_categories */
export interface ExpenseCategory {
  id: string;
  name: string;
}

/** Tabela purchase_invoices */
/** Linha da nota (vem do XML da NF-e). A categoria é por item: nota de atacado mistura queijo, bebida e caixa. */
export interface PurchaseInvoiceItem {
  description: string;
  /** código fiscal do produto na NF-e, usado para sugerir a categoria */
  ncm: string;
  totalCents: Cents;
  categoryId: string;
  /** como a categoria foi definida: aprendida do mesmo produto antes, sugerida pelo NCM ou escolhida pela loja */
  categorySource: "aprendida" | "ncm" | "loja";
}

/** Tabela purchase_invoices (+ purchase_invoice_items) */
export interface PurchaseInvoice {
  id: string;
  date: string;
  supplier: string;
  supplierCnpj?: string;
  totalCents: Cents;
  /** xml = itens separados; foto = sem itens, a nota inteira numa categoria */
  source: "xml" | "foto";
  items: PurchaseInvoiceItem[];
  /** só para nota por foto */
  categoryId?: string;
}

export interface MonthResult {
  month: string;
  label: string;
  salesCents: Cents;
  mpFeesCents: Cents;
  purchasesCents: Cents;
  fixedCostsCents: Cents;
  couriersCents: Cents;
  purchasesByCategory: Record<string, Cents>;
}
