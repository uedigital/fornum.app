// Endereço de entrega lançado pela loja: um texto só, "Rua, 10 - Bairro - Cidade/UF - compl.: x - ref.: y".

/** Máximo que o pedido guarda (ver checkDraft). */
export const ADDRESS_MAX = 200;

export interface AddressFields { street: string; number: string; complement: string; district: string; city: string; uf: string; reference: string }

// " - " separa as partes: não pode aparecer dentro de um campo
const clean = (s: string) => s.replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();

export function composeAddress(f: AddressFields): string {
  const city = clean(f.city) && `${clean(f.city)}${f.uf ? `/${f.uf}` : ""}`;
  return [
    [clean(f.street), clean(f.number)].filter(Boolean).join(", "),
    clean(f.district),
    city,
    clean(f.complement) && `compl.: ${clean(f.complement)}`,
    clean(f.reference) && `ref.: ${clean(f.reference)}`,
  ].filter(Boolean).join(" - ").slice(0, ADDRESS_MAX);
}

/** O que vai para o mapa: sem complemento nem referência, que não mudam a rota. */
export const geoText = (address: string) => address.split(" - ").filter((p) => !/^(compl|ref)\.: /.test(p)).join(" - ");

/** O endereço já diz a cidade e o estado: não acrescentar a cidade da loja na busca. */
export const hasUf = (address: string) => /\/[A-Z]{2}( - |$)/.test(address);
