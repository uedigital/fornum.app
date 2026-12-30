// Validade do token do negócio (o do Cadastro Incorporado vence em 60 dias). Só no servidor. Referência: docs/whatsapp-api.md.

import { ready } from "@/lib/db";
import { getSecret } from "@/lib/data/secrets";
import { graph, GraphError } from "./graph";
import { TOKEN_KEY } from "./templates";

const DEFAULT_DAYS = 60;

/** Quando o token recém-trocado vence. null: não vence. */
export async function tokenExpiry(token: string, expiresIn: unknown): Promise<Date | null> {
  const seconds = Number(expiresIn);
  if (seconds > 0) return new Date(Date.now() + seconds * 1000);
  const q = new URLSearchParams({ input_token: token, access_token: `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}` });
  const at = await graph<{ data?: { expires_at?: number } }>(`/debug_token?${q}`).then((r) => r.data?.expires_at, () => undefined);
  if (at === 0) return null;
  return new Date(at && at > 0 ? at * 1000 : Date.now() + DEFAULT_DAYS * 86_400_000);
}

/** POST /messages. Token recusado (código 190) marca a conta como "precisa reconectar". */
export async function postMessage(store: string, token: string, phoneNumberId: string, message: object) {
  try {
    return await graph<{ messages?: { id: string }[] }>(`/${phoneNumberId}/messages`, {
      token, body: { messaging_product: "whatsapp", recipient_type: "individual", ...message },
    });
  } catch (e) {
    // um envio atrasado com o token antigo não marca a conexão que acabou de ser renovada
    if (e instanceof GraphError && e.code === 190 && (await getSecret(store, TOKEN_KEY)) === token) {
      const sql = (await ready())!;
      await sql`update wa_accounts set precisa_reconectar = true where store_slug = ${store}`;
    }
    throw e;
  }
}
