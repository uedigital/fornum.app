// Dados de exemplo da Hugo's Pizza. Nomes de clientes, telefones, fornecedores e
// valores do financeiro são inventados. Só a regra dos motoboys (diária R$ 30) e os
// nomes deles vêm da operação atual.
import type {
  Category,
  ComplementGroup,
  Courier,
  CourierLocation,
  DiningSettings,
  TableSession,
  CourierPayRule,
  Customer,
  DeliverySettings,
  DistanceBand,
  ExpenseCategory,
  MonthResult,
  Order,
  PizzaRules,
  Product,
  ComboFlavorOption,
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
  tagline: "Pizza estilo napolitana, Vila Nova",
  address: "Vila Nova, Novo Hamburgo, RS",
  whatsapp: "(51) 8907-0983",
  accent: "#8E2A1E",
  isOpen: true,
};

// Tabela da Hugo’s, passada pelo Rodrigo em 27/12. Até 5 km a loja cobre parte da entrega (o custo está no preço da pizza).
const fee = [0, 1, 3, 5, 7, 8, 10, 15];
const payout = [7, 7, 8, 8, 8, 8, 10, 15];
const eta = [25, 30, 35, 40, 45, 50, 60, 70];

export const distanceBands: DistanceBand[] = fee.map((f, i) => ({
  id: `b${i + 1}`,
  upToKm: i + 1,
  etaMin: eta[i],
  customerFeeCents: f * 100,
  courierPayoutCents: payout[i] * 100,
}));

export const deliverySettings: DeliverySettings = {
  maxRadiusKm: 8,
  minOrderCents: 3000,
  freeAboveCents: null,
};

// Cardápio real da Hugo’s Pizza, copiado do cardápio público (pedido.brendi.com.br/hugospizza) em 27/12/2026.
// Uma pizza tem um sabor só e não há borda recheada. Os adicionais (refri, topping e molho) são os da loja.
// Grupos de adicionais por produto: conferidos em alguns produtos; os demais seguem o padrão da categoria.
export const categories: Category[] = [
  { id: "tudo20", name: "Tudo 20% off", short: "20% off", position: 1 },
  { id: "pop", name: "Pizzas POP a partir de R$ 39", short: "POP", position: 2 },
  { id: "queridinhas", name: "As queridinhas e mais pedidas da casa", short: "Queridinhas", position: 3 },
  { id: "combos", name: "Combos para grandes momentos", short: "Combos", position: 4 },
  { id: "classicas", name: "Pizza estilo napolitana: clássicas", short: "Clássicas", position: 5 },
  { id: "gourmet", name: "Pizza estilo napolitana: gourmet", short: "Gourmet", position: 6 },
  { id: "doces", name: "Doce, que ti quero doce!", short: "Doces", position: 7 },
  { id: "veganas", name: "Pizzas veganas e vegetarianas", short: "Veganas", position: 8 },
  { id: "bebidas", name: "Bebidas", short: "Bebidas", position: 9 },
];

const R = (reais: number) => Math.round(reais * 100);
const ALL = ["topping", "molho", "refri"];
const p = (
  id: string,
  categoryId: string,
  name: string,
  description: string,
  price: number,
  extra: Partial<Product> & { promo?: number } = {},
): Product => {
  const { promo, ...rest } = extra;
  return {
    id,
    categoryId,
    name,
    description,
    priceCents: R(price),
    promoPriceCents: promo !== undefined ? R(promo) : null,
    available: true,
    isPizza: !["bebidas", "combos"].includes(categoryId),
    complementGroupIds: ["refri"],
    ...rest,
  };
};

export const products: Product[] = [
  p("t20-costela", "tudo20", "Pizza de Costela Desfiada", "Molho de tomate napolitano, mozzarella de vaca e costela desfiada bem temperada", 65, { promo: 52 }),
  p("t20-atum", "tudo20", "Pizza Atum com Picles de Cebola Roxa (Tonno & Cipolle)", "Molho de tomate italiano, mozzarella de vaca, atum, picles de cebola roxa e orégano", 59, { promo: 47.2 }),
  p("t20-diavola", "tudo20", "Diávola (Pepperoni e Azeitonas)", "Molho de tomates italianos, mozzarella de vaca, pepperoni fatiado e azeitonas pretas", 59, { promo: 47.2 }),
  p("t20-milanese", "tudo20", "Frango Alla Milanese", "Molho de tomates italianos, frango desfiado, presunto cozido, mozzarella de vaca e orégano", 59, { promo: 47.2 }),
  p("t20-matriciana", "tudo20", "Matriciana (Provolone, Bacon e Alho)", "Molho de tomate, alho fatiado, bacon, provolone ralado e pimenta-do-reino moída na hora", 59, { promo: 47.2 }),
  p("t20-marinara", "tudo20", "Pizza Marinara", "Molho de tomate, alho fatiado, manjericão, orégano e pimenta preta moída na hora", 45, { promo: 36 }),
  p("t20-palmito", "tudo20", "Pizza Bacon & Palmito", "Molho de tomate italiano, mozzarella de vaca, bacon crocante, palmito e orégano", 59, { promo: 47.2 }),
  p("t20-tomateseco", "tudo20", "Frango & Tomate Seco", "Molho de tomates italianos, frango desfiado e mozzarella de vaca", 59, { promo: 47.2 }),

  p("pop-mussarela", "pop", "Pizza Mussarela Tradicional", "Molho de tomate italiano, mozzarella de vaca e orégano", 45, { promo: 39 }),
  p("pop-alho", "pop", "Pizza de Alho e Óleo", "Molho de tomate italiano, alho fatiado na hora e orégano", 45, { promo: 39 }),
  p("pop-calabresa", "pop", "Pizza Calabresa Moída Picante (Turca)", "Molho italiano, mozzarella de vaca, calabresa moída na hora, pimenta-do-reino e orégano", 45, { promo: 39 }),
  p("pop-milho", "pop", "Pizza de Milho Verde", "Molho de tomate italiano, mozzarella de vaca, milho verde e orégano", 45, { promo: 39 }),
  p("pop-atum", "pop", "Pizza Atum com Picles de Cebola Roxa", "Molho de tomate italiano, mozzarella de vaca, atum, picles de cebola roxa e orégano", 59, { promo: 47.2 }),
  p("pop-costela", "pop", "Pizza de Costela Desfiada", "Molho de tomate napolitano, mozzarella de vaca e costela desfiada bem temperada", 65, { promo: 52 }),
  p("pop-frangoalho", "pop", "Pizza de Frango & Alho", "Molho de tomate napolitano, mozzarella de vaca, frango desfiado e alho", 51, { promo: 42 }),

  p("q-calabrias", "queridinhas", "Pizza Das Calábrias (calabresa e cebola roxa)", "Molho de tomate napolitano, mozzarella de vaca, calabresa, picles de cebola roxa e orégano", 45),
  p("q-baconzito", "queridinhas", "Pizza Baconzito (bacon e cebola roxa)", "Molho de tomate napolitano, mozzarella de vaca, bacon, picles de cebola roxa e orégano", 45),
  p("q-marguerita", "queridinhas", "Pizza Marguerita (mozzarella e tomate cereja)", "Molho de tomate napolitano, mozzarella, tomate cereja e manjericão", 45, { complementGroupIds: ["refri", "molho"] }),
  p("q-frango", "queridinhas", "Pizza de Frango & Orégano", "Molho de tomate napolitano, mozzarella de vaca, frango desfiado e orégano", 45),
  p("q-diavola", "queridinhas", "Pizza Pepperoni Picante com Azeitonas (Diávola)", "Molho de tomate napolitano, mozzarella de vaca, pepperoni, pimenta calabresa flocada, azeitonas e orégano", 59),
  p("q-bgg", "queridinhas", "Pizza BGG (bacon, gorgonzola e geleia de pimenta)", "Molho de tomate napolitano, mozzarella de vaca, bacon, gorgonzola e geleia de pimenta artesanal", 59),

  p("c-capricciosa", "classicas", "Capricciosa (presunto, cogumelos e azeitonas)", "Molho de tomates italianos, mozzarella de vaca, presunto cozido, cogumelos frescos e azeitonas", 45, { complementGroupIds: ALL }),
  p("c-boscaiola", "classicas", "Boscaiola (calabresa e cogumelos)", "Molho de tomates italianos, mozzarella de vaca, calabresa fatiada e cogumelos frescos", 45, { complementGroupIds: ALL }),
  p("c-frangocatupiry", "classicas", "Frango Catupiry", "Molho de tomates italianos, mozzarella de vaca, frango desfiado temperado e requeijão Catupiry", 45, { complementGroupIds: ALL }),
  p("c-alema", "classicas", "Pizza Alemã (molho de ricota, bacon e picles de cebola roxa)", "Molho cremoso de ricota, bacon crocante e picles de cebola roxa", 45, { complementGroupIds: ALL }),
  p("c-portuguesa", "classicas", "Pizza Portuguesa", "Molho de tomates italianos, mozzarella, presunto, pimentão verde, ovos, picles de cebola roxa, azeitonas e orégano", 45, { complementGroupIds: ALL }),
  p("c-cornbacon", "classicas", "Corn Bacon (bacon com milho)", "Molho de tomates italianos, mozzarella de vaca, bacon crocante, milho e orégano", 45, { complementGroupIds: ALL }),
  p("c-frango", "classicas", "Pizza Frango Desfiado com Orégano", "Molho de tomate napolitano, mozzarella de vaca, frango desfiado e orégano", 45, { complementGroupIds: ALL }),
  p("c-milho", "classicas", "Pizza de Milho", "Molho de tomates italianos, mozzarella de vaca, milho e orégano", 45, { complementGroupIds: ALL }),
  p("c-baconzitos", "classicas", "Baconzitos", "Molho de tomates italianos, mozzarella de vaca, bacon crocante, picles de cebola roxa e orégano", 45, { complementGroupIds: ALL }),
  p("c-calabrias", "classicas", "Das Calábrias", "Molho de tomates italianos, mozzarella de vaca, calabresa fatiada, picles de cebola roxa e orégano", 45, { complementGroupIds: ALL }),
  p("c-marinara", "classicas", "Pizza Marinara Tradicional Italiana (sem queijo)", "Molho de tomate napolitano, alho, pimenta-do-reino moída na hora e orégano", 45, { complementGroupIds: ALL }),
  p("c-margherita", "classicas", "Pizza Margherita Tradicional (tomate cereja e manjericão)", "Molho de tomate napolitano, mozzarella de vaca, tomate cereja e manjericão fresco", 45, { complementGroupIds: ALL }),
  p("c-catupiresa", "classicas", "Catupiresa", "Molho de tomates italianos, mozzarella de vaca, calabresa picada e requeijão Catupiry", 45, { complementGroupIds: ALL }),

  p("g-hugo", "gourmet", "Pizza do Hugo (gorgonzola, calabresa moída e manjericão)", "Molho de tomate napolitano, mozzarella de vaca, gorgonzola, calabresa moída e manjericão fresco", 59, { complementGroupIds: ALL }),
  p("g-baconmel", "gourmet", "Pizza Bacon com Provolone e Mel de Abelha", "Molho de tomate napolitano, mozzarella de vaca, bacon, provolone ralado e mel", 59, { complementGroupIds: ALL }),
  p("g-milanese", "gourmet", "Frango Alla Milanese", "Molho de tomates italianos, frango desfiado, presunto cozido, mozzarella de vaca e orégano", 59, { complementGroupIds: ALL }),
  p("g-matriciana", "gourmet", "Matriciana (provolone, bacon e alho)", "Molho de tomate, alho fatiado, bacon, provolone ralado e pimenta-do-reino moída na hora", 59, { complementGroupIds: ALL }),
  p("g-diavola", "gourmet", "Pizza Pepperoni Picante com Azeitonas (Diávola)", "Molho de tomate napolitano, mozzarella de vaca, pepperoni, pimenta calabresa flocada, azeitonas e orégano", 59, { complementGroupIds: ALL }),
  p("g-sweetchilli", "gourmet", "Provolone e Sweet Chilli", "Molho de creme de ricota, mozzarella de vaca, provolone, tomate cereja e sweet chilli", 59, { complementGroupIds: ALL }),
  p("g-4queijos", "gourmet", "Pizza 4 Queijos Tradicional", "Molho de tomate napolitano, mozzarella de vaca, provolone, Catupiry e gorgonzola", 59, { complementGroupIds: ALL }),
  p("g-4siciliano", "gourmet", "Pizza 4 Queijos Siciliano com raspas de limão siciliano", "Molho de tomates italianos, mozzarella de vaca, Catupiry, gorgonzola, provolone e raspas de limão siciliano", 63, { complementGroupIds: ALL }),
  p("g-hermosa", "gourmet", "Hermosa, CA (provolone, pepperoni e gergelim)", "Molho de tomates italianos, tomate cereja, provolone, pepperoni e gergelim", 59, { complementGroupIds: ALL }),
  p("g-bgg", "gourmet", "Pizza B.G.G. (bacon, gorgonzola e geleia de pimenta)", "Molho de tomate napolitano, mozzarella de vaca, bacon, gorgonzola e geleia de pimenta artesanal", 59, { complementGroupIds: ALL }),
  p("g-tonno", "gourmet", "Pizza Tonno & Cipolle (atum e cebola roxa)", "Molho de tomates italianos, mozzarella de vaca, atum, cebola roxa e azeitonas pretas", 59, { complementGroupIds: ALL }),
  p("g-costela", "gourmet", "Pizza de Costela Desfiada", "Molho de tomate napolitano, mozzarella de vaca e costela desfiada bem temperada", 65, { complementGroupIds: ALL }),
  p("g-palmito", "gourmet", "Pizza Bacon & Palmito", "Molho de tomate italiano, mozzarella de vaca, bacon crocante, palmito e orégano", 59, { complementGroupIds: ALL }),

  p("d-chocolate", "doces", "Pizza de Chocolate", "Ganache de chocolate e chocolate meio amargo por cima", 60, { complementGroupIds: ["molho", "refri"] }),
  p("d-branco", "doces", "Pizza de Chocolate Branco", "Ganache de chocolate branco e raspas de chocolate branco", 60, { complementGroupIds: ["molho", "refri"] }),
  p("d-brigadeiro", "doces", "Pizza Brigadeiro", "Ganache de chocolate, lascas de chocolate e brigadeiro granulado", 65, { complementGroupIds: ["molho", "refri"] }),

  p("v-marinara", "veganas", "Pizza Marinara [Vegana]", "Molho de tomate, alho fatiado, manjericão, orégano e pimenta preta moída na hora", 45, { complementGroupIds: ALL }),
  p("v-funghi", "veganas", "Tomate Seco & Funghi [Vegetariana]", "Molho de tomate, mozzarella de vaca, tomate seco e funghi", 45, { complementGroupIds: ALL }),
  p("v-rucula", "veganas", "Tomate Seco & Rúcula", "Molho de tomates italianos, mozzarella de vaca, rúcula e tomate seco", 45, { available: false, complementGroupIds: ALL }),
  p("v-abobrinha", "veganas", "Pizza Tomate Seco com Abobrinha e Rúcula [Vegana]", "Molho de tomate italiano, tomate seco, abobrinha e rúcula fresca", 45, { available: false, complementGroupIds: ALL }),
  p("v-berinjela", "veganas", "Pizza Abobrinha, Berinjela e Cogumelos [Vegana]", "Molho de tomate, abobrinha, berinjela, cogumelos salteados, orégano e gergelim", 45, { available: false, complementGroupIds: ALL }),

  p("b-coca", "bebidas", "Coca-Cola 600 ml", "Garrafa pet", 9.99, { complementGroupIds: [] }),
  p("b-cocazero", "bebidas", "Coca-Cola Zero 600 ml", "Garrafa pet", 9.99, { complementGroupIds: [] }),
  p("b-guarana", "bebidas", "Refrigerante Guaraná 600 ml", "Garrafa", 8.99, { complementGroupIds: [] }),
  p("b-guaranazero", "bebidas", "Refrigerante Guaraná Zero 600 ml", "Garrafa", 8.99, { complementGroupIds: [] }),

  p("combo-duo-classico", "combos", "Combo Duo Clássico: escolha duas pizzas clássicas", "Duas pizzas clássicas, você escolhe os sabores", 90, {
    promo: 72, complementGroupIds: [],
    combo: { pizzas: 2, flavorOptions: comboClassicas(false), drinks: 0, drinkOptions: [] },
  }),
  p("combo-individual", "combos", "Combo Individual: uma clássica + refri", "Uma pizza clássica e um refri 600 ml", 55, {
    promo: 49.9, complementGroupIds: [],
    combo: { pizzas: 1, flavorOptions: comboClassicas(true), drinks: 1, drinkOptions: ["Coca-Cola 600 ml", "Coca-Cola Zero 600 ml", "Guaraná Antarctica 600 ml", "Guaraná Antarctica Zero 600 ml"] },
  }),
  p("combo-duo-gourmet", "combos", "Combo Duo Gourmet: uma dupla de pizzas gourmet", "Duas pizzas gourmet, você escolhe os sabores", 120, {
    promo: 99, complementGroupIds: ["topping", "molho", "refri"],
    combo: { pizzas: 2, flavorOptions: comboGourmet(true), drinks: 0, drinkOptions: [] },
  }),
  p("combo-super-individual", "combos", "Super Combo Individual: uma gourmet + refri", "Uma pizza gourmet e um refri 600 ml", 69.99, {
    promo: 62, complementGroupIds: [],
    combo: { pizzas: 1, flavorOptions: comboGourmet(false), drinks: 1, drinkOptions: ["Coca-Cola 600 ml", "Coca-Cola Zero 600 ml", "Guaraná Antarctica 600 ml", "Guaraná Antarctica Zero 600 ml"] },
  }),
  p("combo-gaucho", "combos", "Combo do Gaúcho", "Uma pizza de costela e uma pizza de frango", 110, {
    promo: 99, complementGroupIds: ["refri", "topping", "molho"],
    combo: { pizzas: 0, flavorOptions: [], drinks: 0, drinkOptions: [], fixed: ["Pizza de Costela Desfiada", "Pizza de Frango"] },
  }),
];

/** Sabores do combo clássico, com o acréscimo de cada um (como no cardápio da loja). */
function comboClassicas(withFrango: boolean): ComboFlavorOption[] {
  const list: [string, string, number][] = [
    ["alema", "Pizza Alemã (bacon e picles de cebola roxa)", 3],
    ["portuguesa", "Portuguesa", 3],
    ["provolone", "Pizza de Provolone", 2],
    ["marguerita", "Marguerita", 3],
    ["marinara", "Marinara", 0],
    ["cornbacon", "Corn Bacon", 2],
    ...(withFrango ? [["frango", "Pizza de Frango Desfiado", 0] as [string, string, number]] : []),
    ["milho", "Pizza de Milho", 0],
    ["baconzitos", "Baconzitos", 2],
    ["calabrias", "Das Calábrias", 4],
    ["capricciosa", "Capricciosa (presunto, cogumelos e azeitonas)", 0],
    ["boscaiola", "Boscaiola (calabresa e cogumelos)", 3],
  ];
  return list.map(([id, name, extra]) => ({ id, name, extraCents: R(extra) }));
}

function comboGourmet(withAtum: boolean): ComboFlavorOption[] {
  const list: [string, string, number][] = [
    ["matriciana", "Matriciana (provolone, bacon e alho)", 4],
    ["milanese", "Frango Alla Milanese", 2],
    ["diavola", "Diávola (pepperoni)", 0],
    ["baconmel", "Bacon, Provolone & Mel", 2],
    ["4queijos", "4 Queijos Tradicional", 0],
    ["sweetchilli", "Provolone e Sweet Chilli", 0],
    ["hermosa", "Hermosa, CA", 2],
    ["hugo", "Pizza do Hugo", 0],
    ...(withAtum ? [["atum", "Pizza de Atum", 0] as [string, string, number]] : []),
  ];
  return list.map(([id, name, extra]) => ({ id, name, extraCents: R(extra) }));
}

/** Hugo’s: pizza de um sabor, sem borda recheada. Outras lojas escolhem 2, 4 ou 8 sabores e cadastram bordas. */
export const pizzaRules: PizzaRules = {
  maxFlavors: 1,
  pricing: "mais_cara",
  crusts: [],
};

export const complements: ComplementGroup[] = [
  {
    id: "topping",
    name: "Quer acrescentar um topping na sua pizza?",
    max: 20,
    options: [
      { id: "milho", name: "Porção de milho", priceCents: 400 },
      { id: "azeitonas", name: "Porção de azeitonas", priceCents: 400 },
      { id: "ovo", name: "Ovo cozido fatiado", priceCents: 400 },
      { id: "catupiry", name: "Extra de requeijão Catupiry", priceCents: 900 },
      { id: "geleia", name: "Extra de geleia de pimenta", priceCents: 900 },
      { id: "tomatecereja", name: "Extra de tomate cereja fatiado", priceCents: 500 },
      { id: "provolone", name: "Extra de provolone ralado", priceCents: 900 },
      { id: "picles", name: "Extra de picles de cebola roxa", priceCents: 500 },
    ],
  },
  {
    id: "molho",
    name: "Quer molho pra chucar?",
    max: 10,
    options: [
      { id: "m-tomate", name: "Pote de 70 ml de molho de tomate napolitano", priceCents: 400 },
      { id: "m-catupiry", name: "Pote de 70 ml de requeijão Catupiry", priceCents: 600 },
      { id: "m-chocolate", name: "Pote de 70 ml de ganache de chocolate", priceCents: 900 },
      { id: "m-geleia", name: "Pote de 70 ml de geleia de pimenta", priceCents: 900 },
      { id: "m-branco", name: "Pote de 70 ml de ganache de chocolate branco", priceCents: 900 },
    ],
  },
  {
    id: "refri",
    name: "Quer acrescentar um refri?",
    max: 4,
    options: [
      { id: "r-cocazero", name: "Coca-Cola Zero 600 ml", priceCents: 999 },
      { id: "r-coca", name: "Coca-Cola 600 ml", priceCents: 999 },
      { id: "r-guarana", name: "Refrigerante Guaraná 600 ml", priceCents: 999 },
      { id: "r-guaranazero", name: "Refrigerante Guaraná Zero 600 ml", priceCents: 999 },
    ],
  },
];

export const couriers: Courier[] = [
  { id: "felipe", name: "Felipe", phone: "(51) 98301-4471", token: "felipe-k7q2" },
  { id: "patrick", name: "Patrick", phone: "(51) 99118-2093", token: "patrick-m3x8" },
  { id: "rodrigo", name: "Rodrigo", phone: "(51) 98274-6650", token: "rodrigo-p9d4" },
  { id: "thalisson", name: "Thalisson", phone: "(51) 99645-1188", token: "thalisson-w2b6" },
];

/** Posição de exemplo da loja (centro de Novo Hamburgo, aproximado) e dos motoboys no turno. */
export const storeLocation = { lat: -29.6783, lng: -51.1309 };
export const courierLocations: CourierLocation[] = [
  { courierId: "felipe", lat: -29.6912, lng: -51.1178, minutesAgo: 1, status: "em_rota", orderCode: "F-5008", kmFromStore: 2.1 },
  { courierId: "patrick", lat: -29.6421, lng: -51.1012, minutesAgo: 0, status: "em_rota", orderCode: "F-5007", kmFromStore: 5.0 },
  { courierId: "rodrigo", lat: -29.6785, lng: -51.1306, minutesAgo: 2, status: "na_loja", kmFromStore: 0 },
  { courierId: "thalisson", lat: -29.6650, lng: -51.1510, minutesAgo: 14, status: "sem_sinal", kmFromStore: 2.5 },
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
    { courierId: "rodrigo", deliveries: del(["F-4996", "F-5000", "F-5003"], 7), cashReceivedCents: 4500, settled: false },
    { courierId: "thalisson", deliveries: [...del(["F-5006"], 7), ...del(["F-4989"], 8)], cashReceivedCents: 0, settled: false },
  ],
};

export const customers: Customer[] = [
  { id: "juliana", name: "Juliana Rocha", phone: "(51) 98120-1203", orders: 12, lastOrder: "26/12", avgTicketCents: 8600, totalCents: 103200, segment: "recorrente", since: "março", addresses: [{ text: "Rua Exemplo, 1200, Canudos", km: 6.4, source: "cardapio" }], registered: true },
  { id: "marcos", name: "Marcos Silveira", phone: "(51) 98330-3318", orders: 3, lastOrder: "26/12", avgTicketCents: 5900, totalCents: 17700, segment: "recorrente", addresses: [], registered: true },
  { id: "paula", name: "Paula Nunes", phone: "(51) 98550-5547", orders: 0, lastOrder: null, avgTicketCents: 0, totalCents: 0, segment: "novo_contato", addresses: [], registered: false },
  { id: "ana", name: "Ana Paula Lima", phone: "(51) 98260-2690", orders: 4, lastOrder: "26/12", avgTicketCents: 9200, totalCents: 36800, segment: "recorrente", addresses: [{ text: "Rua dos Andradas, 880, Rondônia", km: 7.6, source: "cardapio" }], registered: true },
  { id: "ricardo", name: "Ricardo Mello", phone: "(51) 98880-8841", orders: 6, lastOrder: "12/09", avgTicketCents: 7400, totalCents: 44400, segment: "sumido", addresses: [{ text: "Rua Lima e Silva, 77, Pátria Nova", km: 3.4, source: "cardapio" }], registered: true },
  { id: "fernanda", name: "Fernanda Costa", phone: "(51) 98740-7432", orders: 1, lastOrder: "29/11", avgTicketCents: 4500, totalCents: 4500, segment: "primeiro", addresses: [], registered: true },
  { id: "rafael", name: "Rafael Antunes", phone: "(51) 98600-6015", orders: 2, lastOrder: "26/12", avgTicketCents: 11800, totalCents: 21000, segment: "recorrente", addresses: [{ text: "Rua Bento Gonçalves, 145, Centro", km: 1.8, source: "cardapio" }], registered: true },
  { id: "lucas", name: "Lucas Prado", phone: "(51) 98440-4470", orders: 1, lastOrder: "26/12", avgTicketCents: 4500, totalCents: 4500, segment: "primeiro", addresses: [], registered: true },
  { id: "carla", name: "Carla Wendt", phone: "(51) 98090-0938", orders: 7, lastOrder: "26/12", avgTicketCents: 8100, totalCents: 56700, segment: "recorrente", addresses: [{ text: "Avenida Victor Hugo Kunz, 2300, Liberdade", km: 5.1, source: "cardapio" }], registered: true },
  { id: "bruno", name: "Bruno Kehl", phone: "(51) 98220-2264", orders: 5, lastOrder: "26/12", avgTicketCents: 9900, totalCents: 49500, segment: "recorrente", addresses: [{ text: "Rua Guia Lopes, 4100, Rincão", km: 7.4, source: "cardapio" }], registered: true },
];

const it = (qty: number, name: string, unit: number) => ({ qty, name, unitCents: Math.round(unit * 100), ...(/600 ml/.test(name) ? { drink: true } : {}) });

/** Pedidos do turno; createdAt em minutos desde a abertura (18:30). Agora = minuto 74 (19:44). */
export const NOW_MIN = 74;

const rawOrders: Order[] = [
  {
    id: "o5014", code: "F-5014", status: "preparo", type: "mesa", tableNumber: 3, customerId: "mesa-3", customerName: "Mesa 3", address: null,
    items: [it(1, "Pizza 4 Queijos Tradicional", 59), it(1, "Coca-Cola Zero 600 ml", 9.99)], distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null,
    totalCents: 6400, payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega", cardOnDelivery: "credito" }, createdAt: 68, promisedMin: 25,
  },
  {
    id: "o5013", code: "F-5013", status: "analise", type: "retirada", customerId: "marcos", customerName: "Marcos", address: null,
    items: [it(1, "Pizza do Hugo (gorgonzola, calabresa moída e manjericão)", 59)], distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null,
    totalCents: 5900, payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega", cardOnDelivery: "debito" },
    createdAt: 73, promisedMin: 30, scheduledFor: "20:30",
  },
  {
    id: "o5012", code: "F-5012", status: "preparo", type: "delivery", customerId: "juliana", customerName: "Juliana", address: "Rua Exemplo, 1200, Canudos",
    items: [it(2, "Pizza Marguerita (mozzarella e tomate cereja)", 45), it(1, "Coca-Cola 600 ml", 9.99)], distanceKm: 6.4, deliveryFeeCents: 1000, courierPayoutCents: 1000, courierId: null,
    totalCents: 10700, payment: { method: "pix", channel: "online", status: "aprovado" }, createdAt: 68, promisedMin: 60,
  },
  {
    id: "o5009", code: "F-5009", status: "preparo", type: "delivery", customerId: "ana", customerName: "Ana Paula", address: "Rua dos Andradas, 880, Rondônia",
    items: [{ qty: 1, name: "Combo Duo Clássico", unitCents: 7600, note: "pizza 1: Das Calábrias; pizza 2: Marinara" }], distanceKm: 7.6, deliveryFeeCents: 1500, courierPayoutCents: 1500, courierId: null,
    totalCents: 10700, payment: { method: "credito", channel: "online", status: "aprovado" }, createdAt: 46, promisedMin: 20,
  },
  {
    id: "o5011", code: "F-5011", status: "preparo", type: "delivery", customerId: "rafael", customerName: "Rafael", address: "Rua Bento Gonçalves, 145, Centro",
    items: [it(2, "Pizza BGG (bacon, gorgonzola e geleia de pimenta)", 59)], distanceKm: 1.8, deliveryFeeCents: 100, courierPayoutCents: 700, courierId: null,
    totalCents: 11900, payment: { method: "maquininha", channel: "na_entrega", status: "na_entrega", cardOnDelivery: "credito" }, createdAt: 65, promisedMin: 30,
  },
  {
    id: "o5010", code: "F-5010", status: "pronto", type: "retirada", customerId: "lucas", customerName: "Lucas", address: null,
    items: [it(1, "Pizza Calabresa Moída Picante (Turca)", 39)], distanceKm: null, deliveryFeeCents: 0, courierPayoutCents: 0, courierId: null,
    totalCents: 4500, payment: { method: "pix", channel: "online", status: "aprovado" }, createdAt: 72, promisedMin: 30, customerNotified: true,
  },
  {
    id: "o5008", code: "F-5008", status: "entrega", type: "delivery", customerId: "carla", customerName: "Carla", address: "Avenida Victor Hugo Kunz, 2300, Liberdade",
    items: [it(1, "Pizza Baconzito (bacon e cebola roxa)", 45), it(1, "Refrigerante Guaraná 600 ml", 8.99)], distanceKm: 5.1, deliveryFeeCents: 800, courierPayoutCents: 800, courierId: "felipe",
    totalCents: 6700, payment: { method: "dinheiro", channel: "na_entrega", status: "na_entrega", changeForCents: 10000 }, createdAt: 60, promisedMin: 50,
  },
  {
    id: "o5007", code: "F-5007", status: "entrega", type: "delivery", customerId: "bruno", customerName: "Bruno", address: "Rua Guia Lopes, 4100, Rincão",
    items: [it(1, "Pizza de Costela Desfiada", 65), it(1, "Pizza Das Calábrias (calabresa e cebola roxa)", 45)], distanceKm: 7.4, deliveryFeeCents: 1500, courierPayoutCents: 1500, courierId: "patrick",
    totalCents: 12400, payment: { method: "credito", channel: "online", status: "aprovado" }, createdAt: 53, promisedMin: 90,
  },
];

/** total = itens + taxa de entrega, calculado para não haver conta errada no exemplo */
export const orders: Order[] = rawOrders.map((o) => ({ ...o, totalCents: o.items.reduce((t, i) => t + i.qty * i.unitCents, 0) + o.deliveryFeeCents }));


export const FINALIZED_TODAY = 18;

export const diningSettings: DiningSettings = { tables: 20, serviceFeeOn: true, serviceFeePct: 10 };

export const tableSessions: TableSession[] = [
  {
    table: 3, openedAt: "19:05", guests: 4, billRequested: false,
    rounds: [
      { orderCode: "F-4998", status: "servido", at: "19:08", items: [it(1, "Pizza do Hugo (gorgonzola, calabresa moída e manjericão)", 59), it(2, "Coca-Cola 600 ml", 9.99)] },
      { orderCode: "F-5014", status: "cozinha", at: "19:38", items: [it(1, "Pizza 4 Queijos Tradicional", 59), it(1, "Coca-Cola Zero 600 ml", 9.99)] },
    ],
  },
  {
    table: 7, openedAt: "18:52", guests: 2, billRequested: true,
    rounds: [{ orderCode: "F-4994", status: "servido", at: "18:55", items: [it(1, "Pizza Marguerita (mozzarella e tomate cereja)", 45), it(2, "Refrigerante Guaraná 600 ml", 8.99)] }],
  },
  {
    table: 12, openedAt: "19:40", guests: 3, billRequested: false,
    rounds: [],
  },
];

/**
 * Pedido de marketplace de exemplo, para o app do motoboy. Só aparece no Fornum quando a integração com o iFood
 * entrar; o código de entrega é o que o app do iFood mostra ao cliente, conferido pela API do iFood.
 */
export const marketplaceOrders: Order[] = [
  {
    id: "if7731", code: "iFood 7731", channel: "ifood", status: "entrega", type: "delivery", customerId: "if-cliente", customerName: "Leandro",
    address: "Rua das Acácias, 512, Operário", items: [it(1, "Pizza Calabresa Moída Picante (Turca)", 39), it(1, "Refrigerante Guaraná 600 ml", 8.99)],
    distanceKm: 3.7, deliveryFeeCents: 500, courierPayoutCents: 800, courierId: "felipe", totalCents: 5299,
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
