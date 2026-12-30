// Níveis de acesso do painel. Usado no proxy, nas rotas e nas telas.

export type Role = "admin" | "gerente" | "cozinha";

export const ROLE_LABEL: Record<Role, string> = { admin: "Administrador", gerente: "Gerente", cozinha: "Cozinha" };

export const ROLE_HELP: Record<Role, string> = {
  admin: "Vê e muda tudo, inclusive preços, recebimento e equipe. Entra com verificação em 2 etapas.",
  gerente: "Toca a operação: pedidos, cozinha, entrega, motoboys, clientes e o caixa (entradas e saídas). Pode esgotar ou pausar itens. Não vê o financeiro (CMV e notas), não muda preços, taxas nem a conta de recebimento.",
  cozinha: "Vê só a tela da cozinha (KDS).",
};

export const isRole = (v: unknown): v is Role => v === "admin" || v === "gerente" || v === "cozinha";

/** Primeira tela de cada nível. */
export const homeOf = (r: Role) => (r === "cozinha" ? "/cozinha" : "/loja");

/** Quem abre cada caminho protegido. */
export function canOpen(role: Role, path: string): boolean {
  if (role === "admin") return true;
  if (role === "cozinha") return path === "/cozinha" || path.startsWith("/cozinha/") || (path.startsWith("/api/pedidos") && !path.startsWith("/api/pedidos/motoboys"));
  // gerente: a operação e o caixa. Fica de fora: o índice de telas (inclusive as do cliente),
  // o Financeiro (CMV, notas XML), as Integrações, as Campanhas, a importação e as etiquetas de clientes, as Configurações e a gestão da equipe.
  // No cardápio a rota aceita, mas só grava o disponível / em falta.
  if (path === "/") return false;
  return !["/loja/configuracoes", "/loja/integracoes", "/loja/clientes/campanhas", "/api/clientes/importar", "/api/clientes/etiquetas", "/loja/financeiro", "/api/equipe", "/api/financeiro", "/api/configuracoes"].some((p) => path.startsWith(p));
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
