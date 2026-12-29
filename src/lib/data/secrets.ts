// Chaves secretas de cada loja (tokens da API de Conversões do Meta e da Events API do TikTok). Só no servidor.
// No Supabase ficam no Vault (criptografadas pelo próprio Supabase). Sem Vault (banco local),
// ficam numa tabela com criptografia AES-256-GCM. Nunca voltam para a tela: o painel só sabe se existe.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ready } from "@/lib/db";

const name = (store: string, key: string) => `fornum:${store}:${key}`;
let vault: boolean | null = null;

async function hasVault(): Promise<boolean> {
  if (vault !== null) return vault;
  const sql = await ready();
  if (!sql) return (vault = false);
  try {
    await sql`select 1 from vault.decrypted_secrets limit 1`;
    vault = true;
  } catch {
    vault = false;
  }
  return vault;
}

function cipherKey() {
  return createHash("sha256").update(process.env.FORNUM_SECRET_KEY ?? process.env.POSTGRES_URL ?? "fornum-local").digest();
}
const enc = (v: string) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const out = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), out]).toString("base64");
};
const dec = (v: string) => {
  const b = Buffer.from(v, "base64");
  const d = createDecipheriv("aes-256-gcm", cipherKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
};

export async function setSecret(store: string, key: string, value: string | null) {
  const sql = await ready();
  if (!sql) throw new Error("sem_banco");
  const n = name(store, key);
  if (await hasVault()) {
    const [row] = await sql<{ id: string }[]>`select id from vault.secrets where name = ${n}`;
    if (value === null) {
      if (row) await sql`delete from vault.secrets where id = ${row.id}`;
    } else if (row) await sql`select vault.update_secret(${row.id}::uuid, ${value})`;
    else await sql`select vault.create_secret(${value}, ${n}, ${"Fornum: token de integração da loja"})`;
    return;
  }
  if (value === null) await sql`delete from store_secrets where name = ${n}`;
  else await sql`insert into store_secrets (name, value) values (${n}, ${enc(value)}) on conflict (name) do update set value = excluded.value, updated_at = now()`;
}

export async function getSecret(store: string, key: string): Promise<string | null> {
  const sql = await ready();
  if (!sql) return null;
  const n = name(store, key);
  if (await hasVault()) {
    const [row] = await sql<{ v: string }[]>`select decrypted_secret as v from vault.decrypted_secrets where name = ${n}`;
    return row?.v ?? null;
  }
  const [row] = await sql<{ value: string }[]>`select value from store_secrets where name = ${n}`;
  try {
    return row ? dec(row.value) : null;
  } catch {
    return null;
  }
}

/** Onde as chaves estão guardadas, para o painel mostrar. */
export async function secretsPlace(): Promise<"vault" | "tabela" | "sem_banco"> {
  if (!(await ready())) return "sem_banco";
  return (await hasVault()) ? "vault" : "tabela";
}

/** Chave interna do Fornum (não é de loja): usada para o reenvio automático chamar o Fornum. */
export async function systemSecret(key: string): Promise<string | null> {
  const current = await getSecret("_sistema", key);
  if (current) return current;
  const v = randomBytes(24).toString("base64url");
  try {
    await setSecret("_sistema", key, v);
  } catch {
    return null;
  }
  return v;
}
