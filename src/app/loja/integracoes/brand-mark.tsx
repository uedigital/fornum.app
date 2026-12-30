// Logotipos das integrações. Os ícones vêm do pacote simple-icons (CC0), mas as marcas pertencem
// aos seus donos e são usadas só para indicar com qual serviço é a integração.
// Para uma marca fora do pacote (99Food, Keeta), coloque o arquivo oficial em public/marcas/<nome>.svg
// ou .png e publique de novo. Sem arquivo, o cartão mostra só o nome. Não desenhar logotipo.

import { siGoogle, siGoogletagmanager, siIfood, siMeta, siTiktok, siWhatsapp } from "simple-icons";

const ICONS = { ifood: siIfood, meta: siMeta, tiktok: siTiktok, tagmanager: siGoogletagmanager, google: siGoogle, whatsapp: siWhatsapp };
const NAMES = { "99food": "99Food", keeta: "Keeta" };

export type BrandName = keyof typeof ICONS | keyof typeof NAMES;

export function BrandMark({ name }: { name: BrandName }) {
  const files = (process.env.MARCAS ?? "").split(",");
  const file = [`${name}.svg`, `${name}.png`].find((f) => files.includes(f));
  const icon = name in ICONS ? ICONS[name as keyof typeof ICONS] : null;
  const label = icon?.title ?? NAMES[name as keyof typeof NAMES];
  // eslint-disable-next-line @next/next/no-img-element
  if (file) return <img src={`/marcas/${file}`} alt={label} height={26} />;
  if (!icon) return null;
  return (
    <svg viewBox="0 0 24 24" width={26} height={26} fill={`#${icon.hex}`} role="img" aria-label={label}>
      <path d={icon.path} />
    </svg>
  );
}
