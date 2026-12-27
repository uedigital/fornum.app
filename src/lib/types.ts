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
}

export interface ComplementGroup {
  id: string;
  name: string;
  options: { id: string; name: string; priceCents: Cents }[];
}

export type OrderStatus =
  | "analise"
  | "preparo"
  | "pronto"
  | "entrega"
  | "finalizado"
  | "cancelado";

export type OrderType = "delivery" | "retirada";

/** Online pelo Mercado Pago: só Pix e crédito (débito online fora, decisão de 26/12). Na entrega: maquininha (crédito ou débito) ou dinheiro. */
export type PaymentMethod = "pix" | "credito" | "maquininha" | "dinheiro";

export interface Payment {
  method: PaymentMethod;
  /** online = Mercado Pago; na_entrega = maquininha ou dinheiro */
  channel: "online" | "na_entrega";
  status: "aprovado" | "pendente" | "recusado" | "na_entrega";
  /** só maquininha */
  cardOnDelivery?: "credito" | "debito";
  /** só dinheiro */
  changeForCents?: Cents;
}

export interface OrderItem {
  qty: number;
  name: string;
  unitCents: Cents;
  note?: string;
}

export interface Order {
  id: string;
  code: string;
  /** de onde veio: cardápio próprio ou marketplace (integração depois que o MVP estiver redondo) */
  channel?: "proprio" | "ifood" | "99food";
  status: OrderStatus;
  type: OrderType;
  customerId: string;
  customerName: string;
  /** endereço de entrega copiado no momento do pedido */
  address: string | null;
  items: OrderItem[];
  /** cópia do momento da venda */
  distanceKm: number | null;
  deliveryFeeCents: Cents;
  courierPayoutCents: Cents;
  courierId: string | null;
  totalCents: Cents;
  payment: Payment;
  /** minutos do turno (0 = abertura) */
  createdAt: number;
  /** minutos previstos até entregar ou ficar pronto */
  promisedMin: number;
  scheduledFor?: string;
  customerNotified?: boolean;
}

export interface SavedAddress {
  text: string;
  /** distância da rota até a loja, do Google Maps (cache por endereço) */
  km: number;
  /** de onde veio: digitado no cardápio, na conversa ou pela loja */
  source: "cardapio" | "conversa" | "loja";
}

export type CustomerSegment = "recorrente" | "primeiro" | "sumido" | "novo_contato";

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
