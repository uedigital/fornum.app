// Tipos e textos que o servidor e a tela usam.

export interface InboxContact { id: number; name: string; phone: string; preview: string; at: string; unread: number; registered: boolean }
export interface InboxMessage { id: number; out: boolean; source: "cliente" | "fornum" | "celular"; type: string; text: string | null; status: string | null; error: string | null; order: string | null; at: string }
export interface InboxThread {
  contact: InboxContact;
  windowOpen: boolean;
  optedOut: boolean;
  /** dá para cadastrar pelo telefone (só número do Brasil) */
  canRegister: boolean;
  messages: InboxMessage[];
  customer: { name: string; phone: string; marketingOptIn: boolean; orders: { code: string; status: string; totalCents: number; at: string }[] } | null;
}
export interface Inbox { connected: boolean; phone?: string; contacts?: InboxContact[]; thread?: InboxThread | null }

export const WINDOW_CLOSED = "O cliente não mandou mensagem nas últimas 24 horas. Pelo WhatsApp oficial, só dá para responder dentro desse prazo.";

/** Valor estimado por mensagem de marketing no Brasil (ver docs/whatsapp-api.md). */
export const MARKETING_CENTS = 32;

export interface CampaignRow { id: number; name: string; template: string; audience: string; at: string; status: "agendada" | "enviando" | "enviada" | "cancelada"; total: number; pending: number; sent: number; delivered: number; read: number; errors: number; skipped: number }
