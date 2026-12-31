// Título e descrição automáticos do cardápio no Google (a loja pode trocar na aba Integrações).

import type { StoreAddress } from "@/lib/data/flags";

export function autoTitle(name: string, city: string): string {
  const t = `${name}: pizza e delivery em ${city}`;
  return t.length <= 60 ? t : `${name}: pizza e delivery`.slice(0, 60);
}

export function autoDescription(name: string, city: string, address: StoreAddress | null, online: boolean, offers: { delivery: boolean; pickup: boolean }): string {
  const how = offers.delivery && offers.pickup ? "entrega ou retirada" : offers.delivery ? "entrega" : "retirada na loja";
  const paid = offers.delivery ? "pagamento na entrega" : "pagamento na retirada";
  const where = address?.district ? `${address.district}, ${city}` : city;
  const d = `Peça na ${name}, em ${where}. Cardápio com preços e fotos, ${how}, ${online ? "Pix, cartão ou " : ""}${paid}.`;
  return d.length <= 155 ? d : `Peça na ${name}, em ${city}. Cardápio com preços, ${how}${online ? ", Pix e cartão" : ""}.`;
}
