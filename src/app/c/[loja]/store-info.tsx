import type { DistanceBand, DeliverySettings, Product, Category, Store } from "@/lib/types";
import { WEEKDAYS, type StoreHours } from "@/lib/hours";
import { addressLine, type StoreAddress } from "@/lib/data/flags";
import { money } from "@/lib/money";

const SCHEMA_DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Horário em texto, agrupando dias iguais: "Terça a domingo, das 18:00 às 23:30". */
function hoursText(h: StoreHours | null): string | null {
  if (!h || !h.days.some((d) => d.open)) return null;
  const parts: string[] = [];
  let i = 0;
  while (i < 7) {
    const d = h.days[i];
    if (!d.open) { i++; continue; }
    let j = i;
    while (j + 1 < 7 && h.days[j + 1].open && h.days[j + 1].from === d.from && h.days[j + 1].to === d.to) j++;
    const days = i === j ? WEEKDAYS[i] : `${WEEKDAYS[i]} a ${WEEKDAYS[j].toLowerCase()}`;
    parts.push(`${days}, das ${d.from} às ${d.to}`);
    i = j + 1;
  }
  return parts.join("; ");
}

/**
 * Perguntas e respostas sobre a loja, visíveis no fim do cardápio, e os dados estruturados (Restaurant e Menu).
 * Tudo sai do que a loja cadastrou: o que não está cadastrado não aparece.
 */
export function StoreInfo({ store, address, hours, bands, settings, categories, products, menuUrl, image, instagram, online, offers }: {
  offers: { delivery: boolean; pickup: boolean };
  store: Store;
  online: boolean;
  address: StoreAddress | null;
  hours: StoreHours | null;
  bands: DistanceBand[];
  settings: DeliverySettings;
  categories: Category[];
  products: Product[];
  menuUrl: string;
  image: string | null;
  instagram: string;
}) {
  const city = address?.city ?? store.city;
  const where = address ? addressLine(address) : store.address;
  const hText = hoursText(hours);
  const fees = bands.map((b) => b.customerFeeCents).filter((c) => c > 0);
  const phoneDigits = store.whatsapp.replace(/\D/g, "");
  const qa: { q: string; a: string }[] = [];
  if (hText) qa.push({ q: `Qual o horário da ${store.name}?`, a: `${hText}.` });
  qa.push({ q: `Onde fica a ${store.name}?`, a: offers.pickup ? `${where}. Dá para retirar no balcão, sem taxa e sem pedido mínimo.` : `${where}.` });
  if (offers.delivery && bands.length) {
    const fee = fees.length ? (Math.min(...fees) === Math.max(...fees) ? `A taxa é de ${money(fees[0])}` : `A taxa vai de ${money(Math.min(...fees))} a ${money(Math.max(...fees))}, conforme a distância`) : "A entrega não tem taxa";
    const min = settings.minOrderCents > 0 ? ` O pedido mínimo para entrega é ${money(settings.minOrderCents)}.` : "";
    const free = settings.freeAboveCents ? ` Acima de ${money(settings.freeAboveCents)}, a entrega é grátis.` : "";
    qa.push({ q: `A ${store.name} faz entrega?`, a: `Sim, até ${String(settings.maxRadiusKm).replace(".", ",")} km da loja, em ${city}. ${fee}.${min}${free} Digite o endereço no cardápio para ver a taxa e o tempo.` });
  }
  qa.push({ q: "Quais as formas de pagamento?", a: `${online ? "Pelo cardápio: Pix ou cartão de crédito. " : ""}${offers.delivery && offers.pickup ? "Na entrega ou na retirada" : offers.delivery ? "Na entrega" : "Na retirada"}: cartão na maquininha ou dinheiro.` });
  qa.push({ q: "Como faço o pedido?", a: `Escolha no cardápio, coloque na sacola e finalize. ${phoneDigits ? `Dúvidas pelo WhatsApp ${store.whatsapp}.` : ""}`.trim() });

  const offerOf = (p: Product) => ({ "@type": "Offer", price: ((p.promoPriceCents ?? p.priceCents) / 100).toFixed(2), priceCurrency: "BRL", availability: p.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    "@id": `${menuUrl}#loja`,
    name: store.name,
    url: menuUrl,
    ...(image ? { image } : {}),
    ...(phoneDigits ? { telephone: `+55${phoneDigits}` } : {}),
    servesCuisine: ["Pizza"],
    acceptsReservations: false,
    paymentAccepted: `${online ? "Pix, " : ""}cartão de crédito, cartão de débito, dinheiro`,
    currenciesAccepted: "BRL",
    ...(address
      ? { address: { "@type": "PostalAddress", streetAddress: `${address.street}, ${address.number}${address.complement ? `, ${address.complement}` : ""}`, addressLocality: address.city, addressRegion: address.state, postalCode: address.cep, addressCountry: "BR" } }
      : {}),
    ...(hours && hours.days.some((d) => d.open)
      ? { openingHoursSpecification: hours.days.flatMap((d, i) => (d.open ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${SCHEMA_DAY[i]}`, opens: d.from, closes: d.to }] : [])) }
      : {}),
    ...(instagram ? { sameAs: [`https://www.instagram.com/${instagram}`] } : {}),
    hasMenu: {
      "@type": "Menu",
      url: menuUrl,
      inLanguage: "pt-BR",
      hasMenuSection: categories
        .map((c) => ({ c, items: products.filter((p) => p.categoryId === c.id) }))
        .filter((s) => s.items.length)
        .map(({ c, items }) => ({
          "@type": "MenuSection",
          name: c.name,
          hasMenuItem: items.map((p) => ({ "@type": "MenuItem", name: p.name, ...(p.description ? { description: p.description } : {}), offers: offerOf(p) })),
        })),
    },
  };

  return (
    <section className="cx-info" aria-labelledby="cx-info-t">
      <h2 id="cx-info-t">Sobre a {store.name}</h2>
      <dl>
        {qa.map((x) => (
          <div key={x.q}>
            <dt>{x.q}</dt>
            <dd>{x.a}</dd>
          </div>
        ))}
      </dl>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </section>
  );
}
