// Tipos e textos que o servidor e a tela usam.

export interface InboxContact { id: number; name: string; phone: string; preview: string; at: string; unread: number; registered: boolean; needs: boolean; reason: string | null }
export interface InboxMessage { id: number; out: boolean; source: "cliente" | "fornum" | "celular" | "atendente"; type: string; text: string | null; status: string | null; error: string | null; order: string | null; at: string }
export interface InboxThread {
  contact: InboxContact;
  windowOpen: boolean;
  optedOut: boolean;
  /** dá para cadastrar pelo telefone (só número do Brasil) */
  canRegister: boolean;
  messages: InboxMessage[];
  customer: { name: string; phone: string; marketingOptIn: boolean; orders: { code: string; status: string; totalCents: number; at: string }[] } | null;
}
/** Validade da conexão com a Meta: "vencendo" nos últimos 10 dias. */
export type ConnectionState = "ok" | "vencendo" | "vencida";
export function connectionState(expiresAt: Date | null, refused: boolean, now = Date.now()): ConnectionState {
  if (refused || (expiresAt && expiresAt.getTime() <= now)) return "vencida";
  return expiresAt && expiresAt.getTime() - now <= 10 * 86_400_000 ? "vencendo" : "ok";
}
/** DD/MM/AAAA no horário de Brasília. */
export const longDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
export const renewText = (iso: string) => `Reconecte o WhatsApp até ${longDay(iso).slice(0, 5)} para não parar os avisos e o atendente`;

export interface Inbox { test?: boolean; renew?: { state: ConnectionState; until: string | null }; connected: boolean; phone?: string; contacts?: InboxContact[]; thread?: InboxThread | null }

export const WINDOW_CLOSED = "O cliente não mandou mensagem nas últimas 24 horas. Pelo WhatsApp oficial, só dá para responder dentro desse prazo.";

export const TEST_WINDOW = "Para iniciar a conversa, mande antes uma mensagem do seu celular para o número de teste ou use um modelo aprovado, como hello_world.";
export const TEST_RECIPIENT = "Esse celular não está na lista de destinatários do número de teste. Adicione em WhatsApp, Configuração da API, na Meta.";

// Preços estimados da Meta no Brasil, num lugar só (ver docs/whatsapp-api.md). Quem cobra é a Meta.
/** por mensagem de marketing entregue, em centavos de real */
export const MARKETING_CENTS = 32;
/** por aviso (utilidade) ou resposta na conversa (atendimento) acima da franquia */
export const SERVICE_CENTS = 4;
export const SERVICE_USD = 0.0078;
/** respostas na conversa sem cobrança por número, por mês */
export const SERVICE_FREE_PER_MONTH = 1000;

export interface CampaignRow { id: number; name: string; template: string; audience: string; at: string; status: "agendada" | "enviando" | "enviada" | "cancelada"; total: number; pending: number; sent: number; delivered: number; read: number; errors: number; skipped: number }

/** Número que o Administrador pode escolher quando a Meta não informa qual conectar. */
export interface WaChoice { wabaId: string; phoneNumberId: string; phone: string; name: string }
