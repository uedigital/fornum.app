// Apps de delivery que entram no quadro. Pode ser importado no navegador (sem segredos).
// Os pedidos de todos guardam o mesmo formato em orders.external (IfoodInfo); `app` diz de quem é.

export type OdAppId = "99food"; // a Keeta entra aqui (mesmo padrão Open Delivery)
export type MarketApp = "ifood" | OdAppId;

export const APP_NAME: Record<MarketApp, string> = { ifood: "iFood", "99food": "99Food" };

export const appOf = (x?: { app?: OdAppId } | null): MarketApp => x?.app ?? "ifood";
export const appName = (x?: { app?: OdAppId } | null) => APP_NAME[appOf(x)];

/** "o iFood", "a 99Food": artigo e contrações de cada app. */
export const ART = {
  ifood: { o: "o", do: "do", no: "no", ao: "ao", pelo: "pelo" },
  "99food": { o: "a", do: "da", no: "na", ao: "à", pelo: "pela" },
} as const satisfies Record<MarketApp, Record<string, string>>;
export const art = (x?: { app?: OdAppId } | null) => ART[appOf(x)];
export const isMarketOrigin = (origin: string | null | undefined): origin is MarketApp => origin === "ifood" || origin === "99food";

/** Motivos de cancelamento do padrão Open Delivery, como a 99Food lista na homologação. */
export const OD_CANCEL_REASONS: { code: string; description: string }[] = [
  { code: "UNAVAILABLE_ITEM", description: "Item em falta" },
  { code: "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT", description: "Problema interno da loja" },
  { code: "RESTAURANT_WITHOUT_DELIVERY_PERSON", description: "Loja sem entregador" },
  { code: "DELIVERY_PROBLEM", description: "Problema na entrega" },
  { code: "ORDER_OUTSIDE_THE_DELIVERY_AREA", description: "Endereço fora da área de entrega" },
  { code: "OUTSIDE_DELIVERY_HOURS", description: "Fora do horário de entrega" },
  { code: "OUTDATED_MENU", description: "Cardápio desatualizado" },
  { code: "DUPLICATE_APPLICATION", description: "Pedido duplicado" },
  { code: "BLOCKED_CUSTOMER", description: "Cliente bloqueado" },
  { code: "RISK_AREA", description: "Área de risco" },
  { code: "SYSTEMIC_ISSUES", description: "Problema no sistema" },
];
