// Regras de senha forte e aviso de senha vazada. Só no servidor.

import { createHash } from "node:crypto";

export { PASSWORD_RULE } from "./password-rule";

const COMMON = ["1234567890", "0123456789", "senha12345", "password12", "qwertyuiop", "fornum1234", "hugospizza"];

/** Regras locais. Devolve o motivo da recusa ou null. */
export function weakReason(pw: string, email?: string): string | null {
  if (pw.length < 10) return "A senha precisa ter pelo menos 10 caracteres.";
  if (pw.length > 72) return "A senha pode ter no máximo 72 caracteres.";
  if (!/[A-Za-z]/.test(pw) || !/[^A-Za-z]/.test(pw)) return "Misture letras com números ou símbolos.";
  if (/^(.)\1+$/.test(pw)) return "A senha não pode repetir um caractere só.";
  const low = pw.toLowerCase();
  if (COMMON.some((c) => low.includes(c))) return "Essa senha é muito comum. Escolha outra.";
  const user = email?.split("@")[0]?.toLowerCase();
  if (user && user.length >= 4 && low.includes(user)) return "A senha não pode conter o seu e-mail.";
  return null;
}

/**
 * Consulta o Have I Been Pwned sem mandar a senha: vai só o começo do hash
 * (k-anonimidade). Se o serviço não responder, não bloqueia.
 */
export async function leakedCount(pw: string): Promise<number> {
  const sha = createHash("sha1").update(pw).digest("hex").toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${sha.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return 0;
    const line = (await res.text()).split("\n").find((l) => l.startsWith(sha.slice(5)));
    return line ? Number(line.split(":")[1]) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function passwordProblem(pw: string, email?: string): Promise<string | null> {
  const weak = weakReason(pw, email);
  if (weak) return weak;
  const n = await leakedCount(pw);
  if (n > 0) return `Essa senha já apareceu em vazamentos de dados (${n.toLocaleString("pt-BR")} vezes). Escolha outra.`;
  return null;
}
