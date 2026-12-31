// Modo de teste: número de teste da Meta ligado pelas variáveis WHATSAPP_TEST_*, para gravar o vídeo do App Review.
// O token de teste fica só na variável de ambiente, nunca no banco. Só no servidor. Ver docs/whatsapp-api.md.

import { ready } from "@/lib/db";
import { getSecret } from "@/lib/data/secrets";
import { waOn } from "./graph";

export const TOKEN_KEY = "whatsapp_token";

export function testEnv() {
  const token = process.env.WHATSAPP_TEST_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_TEST_PHONE_NUMBER_ID?.trim();
  const wabaId = process.env.WHATSAPP_TEST_WABA_ID?.trim();
  return waOn() && token && phoneNumberId && wabaId ? { token, phoneNumberId, wabaId } : null;
}

export async function isTestAccount(store: string): Promise<boolean> {
  const sql = await ready();
  if (!sql) return false;
  const [a] = await sql`select 1 from wa_accounts where store_slug = ${store} and teste and status <> 'desconectado'`;
  return !!a;
}

/** Token da conexão da loja: o da variável no número de teste, o do Vault nos outros. */
export async function storeToken(store: string): Promise<string | null> {
  return (await isTestAccount(store)) ? testEnv()?.token ?? null : getSecret(store, TOKEN_KEY);
}
