// Níveis de acesso do painel. Usado no proxy, nas rotas e nas telas.

export type Role = "admin" | "gerente" | "cozinha";

export const ROLE_LABEL: Record<Role, string> = { admin: "Administrador", gerente: "Gerente", cozinha: "Cozinha" };

export const ROLE_HELP: Record<Role, string> = {
  admin: "Vê e muda tudo, inclusive preços, recebimento e equipe. Entra com verificação em 2 etapas.",
  gerente: "Toca a operação: pedidos, cozinha, entrega, motoboys, clientes e financeiro. Pode esgotar ou pausar itens, mas não muda preços nem a conta de recebimento.",
  cozinha: "Vê só a tela da cozinha (KDS).",
};

export const isRole = (v: unknown): v is Role => v === "admin" || v === "gerente" || v === "cozinha";

/** Primeira tela de cada nível. */
export const homeOf = (r: Role) => (r === "cozinha" ? "/cozinha" : "/loja/pedidos");

/** Quem abre cada caminho protegido. */
export function canOpen(role: Role, path: string): boolean {
  if (role === "admin") return true;
  if (role === "cozinha") return path === "/cozinha" || path.startsWith("/cozinha/") || path.startsWith("/api/pedidos");
  // gerente: tudo, menos Configurações (equipe, recebimento, taxas) e a gestão da equipe
  // (no cardápio a rota aceita, mas só grava o disponível / em falta)
  return !path.startsWith("/loja/configuracoes") && !path.startsWith("/api/equipe");
}

/** O que cada nível pode mudar dentro das telas. */
export const can = {
  editPrices: (r: Role) => r === "admin",
  toggleAvailability: (r: Role) => r === "admin" || r === "gerente",
  editDelivery: (r: Role) => r === "admin",
  manageTeam: (r: Role) => r === "admin",
  /** status que cada nível pode gravar num pedido */
  setOrderStatus: (r: Role, to: string) => (r === "cozinha" ? to === "pronto" || to === "preparo" : true),
};

/** Cabeçalhos que o proxy grava para as telas e rotas saberem quem é. */
export const H_ROLE = "x-fornum-role";
export const H_EMAIL = "x-fornum-email";
