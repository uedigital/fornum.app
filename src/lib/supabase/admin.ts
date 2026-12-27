// Cliente com a chave de serviço: cria a conta de quem aceita convite com senha. Só no servidor.

import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

export function supabaseAdmin() {
  const env = supabaseEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!env || !key) return null;
  return createClient(env.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
