// Telefones no WhatsApp. No Brasil o wa_id pode vir sem o nono dígito, então a comparação usa DDD + 8 últimos.

const digits = (s: string) => s.replace(/\D/g, "");

/** DDD + número (10 ou 11 dígitos) de um telefone do Brasil, com ou sem o 55. null se não parece um. */
export function localBr(phone: string): string | null {
  let d = digits(phone);
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if ((d.length !== 10 && d.length !== 11) || !/^[1-9][1-9]/.test(d) || (d.length === 11 && d[2] !== "9") || /^(\d)\1+$/.test(d.slice(2))) return null;
  return d;
}

/** Para onde a API envia: código do país junto. */
export const waNumber = (phone: string) => {
  const l = localBr(phone);
  return l ? `55${l}` : null;
};

/** Chave para juntar cliente e conversa. wa_id de fora do Brasil fica inteiro. */
export function phoneKey(waId: string): string {
  const d = digits(waId);
  const br = d.length >= 12 && !d.startsWith("55") ? null : localBr(d);
  return br ? br.slice(0, 2) + br.slice(-8) : d || waId;
}

/** Telefone para o cadastro do cliente (só Brasil), com o nono dígito dos celulares. */
export function customerPhone(waId: string): string | null {
  const l = localBr(waId);
  if (!l) return null;
  return l.length === 10 && /[6-9]/.test(l[2]) ? `${l.slice(0, 2)}9${l.slice(2)}` : l;
}

export function showPhone(waId: string): string {
  const l = customerPhone(waId);
  if (!l) return `+${digits(waId)}`;
  return l.length === 11 ? `(${l.slice(0, 2)}) ${l.slice(2, 7)}-${l.slice(7)}` : `(${l.slice(0, 2)}) ${l.slice(2, 6)}-${l.slice(6)}`;
}
