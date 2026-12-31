// Validade do token do negócio (o do Cadastro Incorporado vence em 60 dias). Só no servidor. Referência: docs/whatsapp-api.md.

import { ready } from "@/lib/db";
import { graph, GraphError } from "./graph";
import { storeToken } from "./test-mode";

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

/** O mesmo celular do Brasil com ou sem o nono dígito. */
const otherNinth = (to: string) => (/^55\d{2}9\d{8}$/.test(to) ? to.slice(0, 4) + to.slice(5) : /^55\d{10}$/.test(to) ? `${to.slice(0, 4)}9${to.slice(4)}` : null);

/** POST /messages. Token recusado (código 190) marca a conta como "precisa reconectar". */
export async function postMessage(store: string, token: string, phoneNumberId: string, message: object) {
  const post = (m: object) => graph<{ messages?: { id: string }[] }>(`/${phoneNumberId}/messages`, {
    token, body: { messaging_product: "whatsapp", recipient_type: "individual", ...m },
  });
  try {
    try {
      return await post(message);
    } catch (e) {
      // número de teste: a lista de destinatários pode ter o celular com o nono dígito e o wa_id vir sem (ou o contrário)
      const other = token === process.env.WHATSAPP_TEST_TOKEN?.trim() && e instanceof GraphError && e.code === 131030 ? otherNinth((message as { to?: string }).to ?? "") : null;
      if (!other) throw e;
      return await post({ ...message, to: other });
    }
  } catch (e) {
    // um envio atrasado com o token antigo não marca a conexão que acabou de ser renovada
    if (e instanceof GraphError && e.code === 190 && (await storeToken(store)) === token) {
      const sql = (await ready())!;
      await sql`update wa_accounts set precisa_reconectar = true where store_slug = ${store}`;
    }
    throw e;
  }
}
