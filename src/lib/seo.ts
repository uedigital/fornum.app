// Título e descrição automáticos do cardápio no Google (a loja pode trocar na aba Integrações).

import type { StoreAddress } from "@/lib/data/flags";

export function autoTitle(name: string, city: string): string {
  const t = `${name}: pizza e delivery em ${city}`;
  return t.length <= 60 ? t : `${name}: pizza e delivery`.slice(0, 60);
}

export function autoDescription(name: string, city: string, address: StoreAddress | null, online: boolean): string {
  const where = address?.district ? `${address.district}, ${city}` : city;
  const d = `Peça na ${name}, em ${where}. Cardápio com preços e fotos, entrega ou retirada, ${online ? "Pix, cartão ou " : ""}pagamento na entrega.`;
  return d.length <= 155 ? d : `Peça na ${name}, em ${city}. Cardápio com preços, entrega ou retirada${online ? ", Pix e cartão" : ""}.`;
}
