/**
 * Acha um endereço numa mensagem do cliente ("Meu endereço é Rua das Flores, 210, Hamburgo Velho").
 * Regra simples: tipo de logradouro + nome + número, e o que vier depois até o fim da frase (bairro).
 * A loja sempre confirma antes de gravar; no sistema real o Google Maps valida e devolve a rota.
 */
const STREET = String.raw`(?:rua|r\.|avenida|av\.?|travessa|tv\.|estrada|rodovia|alameda|praça|pç\.)`;
const RE = new RegExp(String.raw`\b${STREET}\s+[^,\n.!?]{2,60}?,?\s*(?:n[º°o]?\.?\s*)?\d{1,5}[^\n.!?]{0,60}`, "i");

export function detectAddress(text: string): string | null {
  const m = text.match(RE);
  if (!m) return null;
  const found = m[0].trim().replace(/[,;\s]+$/, "");
  return found.charAt(0).toUpperCase() + found.slice(1);
}
