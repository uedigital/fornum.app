// Ícones dos apps de mapa nos botões de rota. Os desenhos vêm do pacote simple-icons (CC0) e as marcas
// pertencem aos seus donos. O pacote não tem o ícone do Apple Maps, então ele usa a maçã da Apple.

import { siApple, siGooglemaps, siWaze } from "simple-icons";

// O pino do Google vem num traço só, com uma parte para cada cor da marca, nesta ordem.
const GOOGLE_COLORS = ["#34a853", "#fbbc04", "#ea4335", "#4285f4", "#1a73e8"];
const parts = (path: string) => path.split(/(?=M)/);

/** Pino colorido sobre um círculo branco, para aparecer em botão de qualquer cor. */
export function GoogleMapsIcon({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="-6 -6 36 36" width={size} height={size} aria-hidden="true">
      <circle cx="12" cy="12" r="18" fill="#fff" />
      {parts(siGooglemaps.path).map((d, i) => <path key={i} d={d} fill={GOOGLE_COLORS[i]} />)}
    </svg>
  );
}

export function WazeIcon({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="-4 -4 32 32" width={size} height={size} aria-hidden="true">
      <rect x="-4" y="-4" width="32" height="32" rx="7" fill={`#${siWaze.hex}`} />
      <path d={parts(siWaze.path)[0]} fill="#fff" />
      <path d={siWaze.path} fill="#000" />
    </svg>
  );
}

export function AppleIcon({ size = 20 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d={siApple.path} /></svg>;
}
