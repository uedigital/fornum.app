// Dados de exemplo da Hugo's Pizza. Nomes de clientes, telefones, fornecedores e
// valores do financeiro são inventados. Só a regra dos motoboys (diária R$ 30) e os
// nomes deles vêm da operação atual.
import type {
  Category,
  ComplementGroup,
  Courier,
  CourierPayRule,
  Customer,
  DeliverySettings,
  DistanceBand,
  ExpenseCategory,
  MonthResult,
  Order,
  Product,
  PurchaseInvoice,
  Shift,
  Store,
  WaThread,
} from "../types";

export const TENANT = "t_hugos";

export const store: Store = {
  id: "s_hugos",
  tenantId: TENANT,
  slug: "hugos-pizza",
  name: "Hugo’s Pizza",
  city: "Novo Hamburgo",
  tagline: "Pizza napolitana, Novo Hamburgo",
  address: "Novo Hamburgo, RS",
  whatsapp: "(51) 8907-0983",
  accent: "#8E2A1E",
  isOpen: true,
};

const fee = [0, 0, 0, 0, 0, 5, 9, 15, 15, 15];
// proposta para a Hugo’s (27/12): parte de R$ 6 e chega a R$ 12, com R$ 8 (o valor fixo de hoje) na faixa de 5 a 6 km
const payout = [6, 6, 7, 7, 8, 8, 9, 10, 11, 12];
const eta = [25, 30, 35, 40, 50, 50, 60, 90, 90, 100];

export const distanceBands: DistanceBand[] = fee.map((f, i) => ({
  id: `b${i + 1}`,
  upToKm: i + 1,
  etaMin: eta[i],
  customerFeeCents: f * 100,
  courierPayoutCents: payout[i] * 100,
}));

export const deliverySettings: DeliverySettings = {
  maxRadiusKm: 10,
  minOrderCents: 3000,
  freeAboveCents: null,
};

export const categories: Category[] = [
  { id: "classicas", name: "Pizzas clássicas", short: "Clássicas", position: 1 },
  { id: "gourmet", name: "Pizzas gourmet", short: "Gourmet", position: 2 },
  { id: "combos", name: "Combos", short: "Combos", position: 3 },
  { id: "doces", name: "Doces", short: "Doces", position: 4 },
  { id: "veganas", name: "Veganas e vegetarianas", short: "Veganas", position: 5 },
  { id: "bebidas", name: "Bebidas", short: "Bebidas", position: 6 },
];

const p = (
  id: string,
  categoryId: string,
  name: string,
  description: string,
  price: number,
  extra: Partial<Product> = {},
): Product => ({
  id,
  categoryId,
  name,
  description,
  priceCents: price * 100,
  promoPriceCents: null,
  available: true,
  isPizza: !["bebidas"].includes(categoryId),
  ...extra,
});

export const products: Product[] = [
  p("marguerita", "classicas", "Marguerita", "Molho de tomate, mozzarella, tomate cereja e manjericão fresco", 45),
  p("calabresa", "classicas", "Calabresa moída picante", "Calabresa moída, cebola roxa e pimenta calabresa", 45),
  p("cornbacon", "classicas", "Corn Bacon", "Bacon, milho e mozzarella", 45, { promoPriceCents: 3500 }),
  p("capricciosa", "classicas", "Capricciosa", "Presunto, champignon, alcachofra e azeitona preta", 45),
  p("boscaiola", "classicas", "Boscaiola", "Linguiça, champignon e mozzarella", 45, { available: false }),
  p("alhoeoleo", "classicas", "Alho e óleo", "Mozzarella, alho dourado e azeite", 45),
  p("diavola", "gourmet", "Diávola", "Pepperoni, mozzarella e molho de tomate", 59),
  p("4queijos", "gourmet", "4 Queijos", "Mozzarella, provolone, gorgonzola e catupiry", 59),
  p("parma", "gourmet", "Parma e rúcula", "Presunto parma, rúcula e lascas de grana", 64),
  p("burrata", "gourmet", "Burrata", "Burrata inteira, tomate confit e pesto", 69),
  p("duo", "combos", "Combo Duo Clássico", "Duas pizzas clássicas e um refri 2 litros", 92),
  p("familia", "combos", "Combo Família", "Três pizzas clássicas e dois refris 2 litros", 139),
  p("nutella", "doces", "Nutella com morango", "Creme de avelã e morangos frescos", 52),
  p("banana", "doces", "Banana com canela", "Banana, açúcar mascavo e canela", 45),
  p("abobrinha", "veganas", "Abobrinha e tomate seco", "Massa vegana, abobrinha grelhada e tomate seco", 52),
  p("cogumelos", "veganas", "Cogumelos", "Shiitake, shimeji e cebola caramelizada", 55),
  p("coca600", "bebidas", "Coca-Cola 600ml", "Gelada", 7, { isPizza: false }),
  p("guarana2l", "bebidas", "Guaraná 2 litros", "Gelado", 14, { isPizza: false }),
  p("agua", "bebidas", "Água com gás 500ml", "Gelada", 5, { isPizza: false }),
];

export const complements: ComplementGroup[] = [
  {
    id: "topping",
    name: "Quer um topping?",
    options: [
      { id: "borda", name: "Borda recheada de catupiry", priceCents: 1000 },
      { id: "burrata", name: "Burrata extra", priceCents: 1500 },
    ],
  },
  {
    id: "molho",
    name: "Molho para acompanhar",
    options: [
      { id: "pimenta", name: "Azeite de pimenta", priceCents: 400 },
      { id: "pesto", name: "Pesto da casa", priceCents: 500 },
    ],
  },
];

export const couriers: Courier[] = [
  { id: "felipe", name: "Felipe", phone: "(51) 98301-4471", token: "felipe-k7q2" },
  { id: "patrick", name: "Patrick", phone: "(51) 99118-2093", token: "patrick-m3x8" },
  { id: "rodrigo", name: "Rodrigo", phone: "(51) 98274-6650", token: "rodrigo-p9d4" },
  { id: "thalisson", name: "Thalisson", phone: "(51) 99645-1188", token: "thalisson-w2b6" },
];

export const courierPayRule: CourierPayRule = { dailyCents: 3000, minimumCents: 8000 };

const del = (codes: string[], value: number) => codes.map((c) => ({ orderCode: c, payoutCents: value * 100 }));

export const currentShift: Shift = {
  id: "turno-2612-noite",
  label: "Turno da noite, sábado 26/12",
  openedAt: "18:30",
  couriers: [
    { courierId: "felipe", deliveries: del(["F-4990", "F-4991", "F-4993", "F-4995", "F-4997", "F-4999", "F-5002", "F-5004", "F-4988"], 7), cashReceivedCents: 18600, settled: true },
    { courierId: "patrick", deliveries: [...del(["F-4992", "F-4987"], 10), ...del(["F-4994", "F-4998", "F-5001", "F-5005"], 8)], cashReceivedCents: 0, settled: false },
    { courierId: "rodrigo", deliveries: del(["F-4996", "F-5000", "F-5003"], 6), cashReceivedCents: 4500, settled: false },
    { courierId: "thalisson", deliveries: [...del(["F-5006"], 5), ...del(["F-4989"], 6)], cashReceivedCents: 0, settled: false },
  ],
};

export const customers: Customer[] = [
  { id: "juliana", name: "Juliana Rocha", phone: "(51) 98120-1203", orders: 12, lastOrder: "26/12", avgTicketCents: 8600, totalCents: 103200, segment: "recorrente", since: "março", addresses: [{ text: "Rua Exemplo, 1200, Canudos", km: 6.4, source: "cardapio" }], registered: true },
  { id: "marcos", name: "Marcos Silveira", phone: "(51) 98330-3318", orders: 3, lastOrder: "26/12", avgTicketCents: 5900, totalCents: 17700, segment: "recorrente", addresses: [], registered: true },
  { id: "paula", name: "Paula Nunes", phone: "(51) 98550-5547", orders: 0, lastOrder: null, avgTicketCents: 0, totalCents: 0, segment: "novo_contato", addresses: [], registered: false },
  { id: "ana", name: "Ana Paula Lima", phone: "(51) 98260-2690", orders: 4, lastOrder: "26/12", avgTicketCents: 9200, totalCents: 36800, segment: "recorrente", addresses: [{ text: "Rua dos Andradas, 880, Rondônia", km: 9.2, source: "cardapio" }], registered: true },
  { id: "ricardo", name: "Ricardo Mello", phone: "(51) 98880-8841", orders: 6, lastOrder: "12/09", avgTicketCents: 7400, totalCents: 44400, segment: "sumido", addresses: [{ text: "Rua Lima e Silva, 77, Pátria Nova", km: 3.4, source: "cardapio" }], registered: true },
  { id: "fernanda", name: "Fernanda Costa", phone: "(51) 98740-7432", orders: 1, lastOrder: "29/11", avgTicketCents: 4500, totalCents: 4500, segment: "primeiro", addresses: [], registered: true },
  { id: "rafael", name: "Rafael Antunes", phone: "(51) 98600-6015", orders: 2, lastOrder: "26/12", avgTicketCents: 11800, totalCents: 21000, segment: "recorrente", addresses: [{ text: "Rua Bento Gonçalves, 145, Centro", km: 1.8, source: "cardapio" }], registered: true },
  { id: "lucas", name: "Lucas Prado", phone: "(51) 98440-4470", orders: 1, lastOrder: "26/12", avgTicketCents: 4500, totalCents: 4500, segment: "primeiro", addresses: [], registered: true },
  { id: "carla", name: "Carla Wendt", phone: "(51) 98090-0938", orders: 7, lastOrder: "26/12", avgTicketCents: 8100, totalCents: 56700, segment: "recorrente", addresses: [{ text: "Avenida Victor Hugo Kunz, 2300, Liberdade", km: 5.1, source: "cardapio" }], registered: true },
  { id: "bruno", name: "Bruno Kehl", phone: "(51) 98220-2264", orders: 5, lastOrder: "26/12", avgTicketCents: 9900, totalCents: 49500, segment: "recorrente", addresses: [{ text: "Rua Guia Lopes, 4100, Rincão", km: 8.6, source: "cardapio" }], registered: true },
];

const it = (qty: number, name: string, unit: number) => ({ qty, name, unitCents: unit * 100 });

/** Pedidos do turno; createdAt em minutos desde a abertura (18:30). Agora = minuto 74 (19:44). */
export const NOW_MIN = 74;

export const orders: Order[] = [
  {
    id: "o5013", code: "F-5013", status: "analise", type: "retirada", customerId: "marcos", customerName: "Marcos", address: null,
    items: [it(1, "Pizza gourmet Diávola", 59)], distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null,
    totalCents: 5900, payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega", cardOnDelivery: "debito" },
    createdAt: 73, promisedMin: 30, scheduledFor: "20:30",
  },
  {
    id: "o5012", code: "F-5012", status: "preparo", type: "delivery", customerId: "juliana", customerName: "Juliana", address: "Rua Exemplo, 1200, Canudos",
    items: [it(2, "Pizza clássica Marguerita", 45), it(1, "Coca-Cola 600ml", 7)], distanceKm: 6.4, deliveryFeeCents: 900, courierPayoutCents: 800, courierId: null,
    totalCents: 10600, payment: { method: "pix", channel: "online", status: "aprovado" }, createdAt: 68, promisedMin: 60,
  },
  {
    id: "o5009", code: "F-5009", status: "preparo", type: "delivery", customerId: "ana", customerName: "Ana Paula", address: "Rua dos Andradas, 880, Rondônia",
    items: [it(1, "Combo Duo Clássico", 92)], distanceKm: 9.2, deliveryFeeCents: 1500, courierPayoutCents: 1200, courierId: null,
    totalCents: 10700, payment: { method: "credito", channel: "online", status: "aprovado" }, createdAt: 46, promisedMin: 20,
  },
  {
    id: "o5011", code: "F-5011", status: "preparo", type: "delivery", customerId: "rafael", customerName: "Rafael", address: "Rua Bento Gonçalves, 145, Centro",
    items: [it(2, "Pizza gourmet 4 Queijos", 59)], distanceKm: 1.8, deliveryFeeCents: 0, courierPayoutCents: 500, courierId: null,
    totalCents: 11800, payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega", cardOnDelivery: "credito" }, createdAt: 65, promisedMin: 30,
  },
  {
    id: "o5010", code: "F-5010", status: "pronto", type: "retirada", customerId: "lucas", customerName: "Lucas", address: null,
    items: [it(1, "Pizza clássica Calabresa moída picante", 45)], distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null,
    totalCents: 4500, payment: { method: "pix", channel: "online", status: "aprovado" }, createdAt: 72, promisedMin: 30, customerNotified: true,
  },
  {
    id: "o5008", code: "F-5008", status: "entrega", type: "delivery", customerId: "carla", customerName: "Carla", address: "Avenida Victor Hugo Kunz, 2300, Liberdade",
    items: [it(1, "Pizza clássica Capricciosa", 45), it(1, "Guaraná 2 litros", 14)], distanceKm: 5.1, deliveryFeeCents: 500, courierPayoutCents: 700, courierId: "felipe",
    totalCents: 6400, payment: { method: "dinheiro", channel: "na_entrega", status: "na_entrega", changeForCents: 10000 }, createdAt: 60, promisedMin: 50,
  },
  {
    id: "o5007", code: "F-5007", status: "entrega", type: "delivery", customerId: "bruno", customerName: "Bruno", address: "Rua Guia Lopes, 4100, Rincão",
    items: [it(1, "Pizza gourmet Parma e rúcula", 64), it(1, "Pizza clássica Marguerita", 45)], distanceKm: 8.6, deliveryFeeCents: 1500, courierPayoutCents: 1000, courierId: "patrick",
    totalCents: 12400, payment: { method: "credito", channel: "online", status: "aprovado" }, createdAt: 53, promisedMin: 90,
  },
];

export const FINALIZED_TODAY = 18;

/**
 * Pedido de marketplace de exemplo, para o app do motoboy. Só aparece no Fornum quando a integração com o iFood
 * entrar; o código de entrega é o que o app do iFood mostra ao cliente, conferido pela API do iFood.
 */
export const marketplaceOrders: Order[] = [
  {
    id: "if7731", code: "iFood 7731", channel: "ifood", status: "entrega", type: "delivery", customerId: "if-cliente", customerName: "Leandro",
    address: "Rua das Acácias, 512, Operário", items: [it(1, "Pizza clássica Calabresa moída picante", 45), it(1, "Guaraná 2 litros", 14)],
    distanceKm: 3.7, deliveryFeeCents: 0, courierPayoutCents: 700, courierId: "felipe", totalCents: 5900,
    payment: { method: "credito", channel: "online", status: "aprovado" }, createdAt: 66, promisedMin: 40,
  },
];
export const marketplaceCodes: Record<string, string> = { if7731: "4826" };

export const waThreads: WaThread[] = [
  {
    id: "w_juliana", customerId: "juliana", phone: "(51) 98120-1203", name: "Juliana", kind: "cliente", kindLabel: "Cliente, 12 pedidos",
    info: "Cliente desde março, ticket médio R$ 86.", orderCode: "F-5012", unread: 0,
    messages: [
      { from: "in", text: "Boa noite! Acabei de fazer o pedido pelo link.", time: "19:41" },
      { from: "auto", text: "Pedido F-5012 confirmado e enviado para a cozinha.", time: "19:41" },
      { from: "in", text: "Dá pra cortar as duas em 8 fatias?", time: "19:42" },
      { from: "out", text: "Dá sim, Juliana! Já anotei no pedido.", time: "19:43" },
      { from: "in", text: "Perfeito. Chega em quanto tempo?", time: "19:44" },
    ],
  },
  {
    id: "w_paula", customerId: "paula", phone: "(51) 98550-5547", name: "Paula Nunes", kind: "novo_contato", kindLabel: "Novo contato",
    info: "Ainda não fez pedido. Primeira mensagem hoje.", orderCode: null, unread: 2,
    messages: [
      { from: "in", text: "Oi! Vocês entregam no Hamburgo Velho?", time: "19:39" },
      { from: "in", text: "Meu endereço é Rua das Flores, 210, Hamburgo Velho", time: "19:40" },
    ],
  },
  {
    id: "w_ana", customerId: "ana", phone: "(51) 98260-2690", name: "Ana Paula", kind: "cliente", kindLabel: "Cliente, 4 pedidos",
    info: "Ticket médio R$ 92.", orderCode: "F-5009", unread: 1,
    messages: [
      { from: "auto", text: "Pedido F-5009 confirmado e enviado para a cozinha.", time: "19:16" },
      { from: "in", text: "Já saiu?", time: "19:38" },
    ],
  },
  {
    id: "w_marcos", customerId: "marcos", phone: "(51) 98330-3318", name: "Marcos", kind: "cliente", kindLabel: "Cliente, 3 pedidos",
    info: "Prefere retirar na loja.", orderCode: "F-5013", unread: 0,
    messages: [
      { from: "in", text: "Consigo agendar uma Diávola pra retirar?", time: "19:28" },
      { from: "out", text: "Consegue sim! Qual horário?", time: "19:29" },
      { from: "in", text: "Pode ser às 20:30", time: "19:30" },
    ],
  },
  {
    id: "w_laticinios", customerId: null, phone: "(51) 3594-2210", name: "Laticínios Serra", kind: "fornecedor", kindLabel: "Fornecedor",
    info: "Contato marcado como fornecedor. Não entra nos relatórios de clientes.", orderCode: null, unread: 0,
    messages: [{ from: "in", text: "Entrega de mussarela amanhã às 10h", time: "17:05" }],
  },
];

export const expenseCategories: ExpenseCategory[] = [
  { id: "queijos", name: "Queijos e laticínios" },
  { id: "farinhas", name: "Farinhas e massas" },
  { id: "carnes", name: "Carnes e embutidos" },
  { id: "embalagens", name: "Embalagens" },
  { id: "hortifruti", name: "Hortifrúti" },
  { id: "bebidas", name: "Bebidas" },
  { id: "gas", name: "Gás e lenha" },
  { id: "molhos", name: "Molhos e conservas" },
  { id: "limpeza", name: "Limpeza e descartáveis" },
];

export const invoices: PurchaseInvoice[] = [
  {
    id: "nf0", date: "23/12", supplier: "Atacado Exemplo", totalCents: 61500, source: "xml",
    items: [
      { description: "Queijo mussarela peça 4kg", ncm: "04069010", totalCents: 28000, categoryId: "queijos", categorySource: "aprendida" },
      { description: "Refrigerante cola 2L fardo", ncm: "22021000", totalCents: 14500, categoryId: "bebidas", categorySource: "aprendida" },
      { description: "Caixa pizza 35cm pct 50", ncm: "48191000", totalCents: 12000, categoryId: "embalagens", categorySource: "ncm" },
      { description: "Detergente 5L", ncm: "34022000", totalCents: 7000, categoryId: "limpeza", categorySource: "ncm" },
    ],
  },
  { id: "nf1", date: "22/12", supplier: "Laticínios Serra", totalCents: 98000, source: "xml", items: [
    { description: "Mussarela fatiada 4kg", ncm: "04069010", totalCents: 70000, categoryId: "queijos", categorySource: "aprendida" },
    { description: "Catupiry 1,5kg", ncm: "04061090", totalCents: 28000, categoryId: "queijos", categorySource: "aprendida" },
  ] },
  { id: "nf2", date: "20/12", supplier: "Distribuidora Vale", totalCents: 48000, source: "xml", items: [
    { description: "Refrigerante 600ml fardo 12", ncm: "22021000", totalCents: 48000, categoryId: "bebidas", categorySource: "aprendida" },
  ] },
  { id: "nf3", date: "19/12", supplier: "Moinho Sul", totalCents: 62000, source: "xml", items: [
    { description: "Farinha tipo 00 25kg", ncm: "11010010", totalCents: 62000, categoryId: "farinhas", categorySource: "aprendida" },
  ] },
  { id: "nf5", date: "16/12", supplier: "Frigorífico Bom Corte", totalCents: 112000, source: "foto", items: [], categoryId: "carnes" },
];

export const monthResults: MonthResult[] = [
  {
    month: "2026-11", label: "novembro", salesCents: 2010000, mpFeesCents: 28000, purchasesCents: 680000, fixedCostsCents: 420000, couriersCents: 361000,
    purchasesByCategory: { queijos: 205000, farinhas: 118000, carnes: 104000, embalagens: 81000, hortifruti: 52000, bebidas: 46000, gas: 40000, molhos: 34000, limpeza: 6000 },
  },
  {
    month: "2026-12", label: "dezembro", salesCents: 2240000, mpFeesCents: 31000, purchasesCents: 720000, fixedCostsCents: 420000, couriersCents: 395000,
    purchasesByCategory: { queijos: 218000, farinhas: 124000, carnes: 112000, embalagens: 86000, hortifruti: 54000, bebidas: 48000, gas: 42000, molhos: 36000, limpeza: 7000 },
  },
];
