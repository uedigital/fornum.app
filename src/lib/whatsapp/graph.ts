// Chamadas à WhatsApp Cloud API (Graph API da Meta). Só no servidor. Referência: docs/whatsapp-api.md.

const GRAPH = () => process.env.WHATSAPP_GRAPH_BASE ?? "https://graph.facebook.com/v25.0";

/** A integração só liga com as quatro variáveis do app da Meta na Vercel. */
export const waOn = () => !!(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.WHATSAPP_ES_CONFIG_ID && process.env.WHATSAPP_VERIFY_TOKEN);

/** Caminho de teste do Cadastro Incorporado (sem o SDK do Facebook). Nunca na produção da Vercel. */
export const esSimulated = () => process.env.WHATSAPP_ES_SIMULATE === "1" && process.env.VERCEL_ENV !== "production";

export class GraphError extends Error {
  constructor(message: string, readonly code: number | null, readonly status: number) {
    super(message);
  }
}

// limite de ritmo, instabilidade ou falha passageira da Meta: vale tentar de novo
const RETRY_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 133004]);
export const retryable = (e: unknown) => !(e instanceof GraphError) || e.status === 429 || e.status >= 500 || (e.code !== null && RETRY_CODES.has(e.code));

export async function graph<T>(path: string, opts: { token?: string; method?: "GET" | "POST" | "DELETE"; body?: object } = {}): Promise<T> {
  const res = await fetch(`${GRAPH()}${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as { error?: { message?: string; code?: number; error_user_msg?: string; error_data?: { details?: string } } } | null;
  if (!res.ok || data?.error) {
    const e = data?.error;
    throw new GraphError(e?.error_user_msg ?? e?.error_data?.details ?? e?.message ?? `A Meta respondeu ${res.status}`, e?.code ?? null, res.status);
  }
  return data as T;
}
