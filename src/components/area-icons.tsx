"use client";

// Ícones das áreas do painel: linha cacau, preenchimento terracota e argila (tokens --ic-*).
// Animam uma vez no hover/foco do link ou botão em volta e quando ficam ativos.
// Só transform, opacity e pathLength; com "reduzir movimento" ficam parados.

import { motion, useReducedMotion, type TargetAndTransition, type Transition } from "motion/react";
import { useEffect, useRef, useState } from "react";

export type AreaIconName =
  | "pedidos" | "mesas" | "cozinha" | "entrega" | "motoboys" | "cardapio" | "clientes"
  | "atendente" | "caixa" | "financeiro" | "integracoes" | "configuracoes" | "mais";

/** Anima só depois de disparado; parado, o desenho é o SVG puro. */
type Play = (keyframes: TargetAndTransition, extra?: Transition) => { animate?: TargetAndTransition; transition?: Transition };

function gear(cx: number, cy: number, r: number) {
  const points = Array.from({ length: 8 }, (_, i) =>
    [[-17, 0.74], [-10, 1], [10, 1], [17, 0.74]].map(([deg, k]) => {
      const a = ((i * 45 + deg) * Math.PI) / 180;
      return `${(cx + Math.cos(a) * r * k).toFixed(1)} ${(cy + Math.sin(a) * r * k).toFixed(1)}`;
    }),
  );
  return `M${points.flat().join("L")}Z`;
}

/** `big` liga os detalhes finos, que somem no tamanho de menu. */
const ART: Record<AreaIconName, (play: Play, big: boolean) => React.ReactNode> = {
  pedidos: (play, big) => (
    <>
      <rect className="ic-a" x="6" y="8" width="30" height="36" rx="4" />
      <rect className="ic-c" x="11" y="14" width="20" height="25" rx="2" />
      <rect className="ic-b" x="14" y="4" width="14" height="8" rx="2.5" />
      <path d={big ? "M15 20h12M15 25h9" : "M16 21h10"} />
      {big && <path className="ic-b" d="M14 29l11 3-8 7z" />}
      <circle className="ic-b" cx="35" cy="33" r="10" />
      <motion.path d="M30.5 33l3.2 3.4 6-6.6" {...play({ pathLength: [0, 1] }, { delay: 0.1 })} />
    </>
  ),
  mesas: (play) => (
    <>
      <path d="M5 17v27M5 31h8v13M43 17v27M43 31h-8v13" />
      <path d="M24 29v13M17 43h14" />
      <motion.g {...play({ y: [0, -5, 0] })}>
        <path className="ic-b" d="M15 22a9 9 0 0 1 18 0z" />
        <path d="M24 10v3" />
      </motion.g>
      <rect className="ic-a" x="10" y="23" width="28" height="6" rx="3" />
    </>
  ),
  cozinha: (play, big) => (
    <>
      <path className="ic-c" d="M8 23v-5C1 17 2 8 9 8c1-6 12-6 13 0 7 0 8 9 1 10v5z" />
      <circle className="ic-c" cx="37" cy="14" r="8" />
      <path d="M37 14l3-3M37 3v3" />
      {["M15 33c-3-2 3-4 0-7", "M24 33c-3-2 3-4 0-7"].map((d, i) => (
        <motion.path key={d} className="ic-fio" d={d} {...play({ y: [3, -3, 0], opacity: [0, 1, 1] }, { duration: 0.8, delay: i * 0.12 })} />
      ))}
      <path className="ic-a" d="M6 36h28c-1 6-5 8-14 8S7 42 6 36z" />
      <path d="M34 37l11-4" />
      {big && <path d="M9 19h13" />}
    </>
  ),
  entrega: (play, big) => (
    <>
      {big && <motion.path className="ic-fio" d="M1 27h5M1 32h3" {...play({ x: [3, -1, 0], opacity: [0, 1, 1] })} />}
      <motion.g {...play({ x: [0, 4, 0] })}>
        <rect className="ic-b" x="5" y="10" width="15" height="13" rx="2" />
        {big && <path d="M5 15h15" />}
        <path className="ic-a" d="M7 36c0-7 3-10 9-10h8l4 8h5l3-14 6 4 3 12H31l-3 2H18" />
        <path d="M31 13h6l2 9M9 26h13" />
        <circle className="ic-c" cx="13" cy="38" r="6" />
        <circle className="ic-c" cx="38" cy="38" r="6" />
      </motion.g>
    </>
  ),
  motoboys: (play, big) => (
    <>
      <path className="ic-a" d="M4 29C4 18 10 12 19 12s15 6 15 17l-3 13H9z" />
      <rect className="ic-c" x="8" y="23" width="22" height="10" rx="5" />
      <path d="M16 38h6" />
      {big && <path className="ic-fio" d="M39 24c0 6 6 7 4 12-1 4-4 6-8 6" />}
      <motion.g {...play({ scale: [1, 1.3, 1], y: [0, -2, 0] })}>
        <path className="ic-b" d="M39 3c4 0 7 3 7 7 0 5-7 12-7 12s-7-7-7-12c0-4 3-7 7-7z" />
        <circle className="ic-c" cx="39" cy="10" r="2.2" />
      </motion.g>
    </>
  ),
  cardapio: (play, big) => (
    <>
      <rect className="ic-a" x="7" y="5" width="34" height="38" rx="4" />
      <motion.g style={{ originX: 0 }} {...play({ scaleX: [0.12, 1] }, { duration: 0.55 })}>
        <rect className="ic-c" x="13" y="5" width="28" height="38" rx="3" />
        <path className="ic-b" d="M18 12l13 3-9 9z" />
        <path d="M19 31h16M19 37h11" />
        {big && <path className="ic-a" d="M32 5v12l3-3 3 3V5z" />}
      </motion.g>
    </>
  ),
  clientes: (play) => (
    <>
      <circle className="ic-b" cx="34" cy="28" r="5.5" />
      <path className="ic-b" d="M25 44c0-7 4-10 9-10s10 3 10 10z" />
      <circle className="ic-a" cx="15" cy="21" r="8" />
      <path className="ic-a" d="M3 44c0-9 5-13 12-13s12 4 12 13z" />
      <path className="ic-c" d="M29 3h13a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-6 4v-4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z" />
      <motion.path className="ic-a ic-sem-linha" d="M35.5 15.5l-5-4.6c-2.6-3 1.7-7 5-3.4 3.300-3.600 7.6.4 5 3.400z" {...play({ scale: [1, 1.4, 0.95, 1.25, 1] }, { duration: 0.8 })} />
    </>
  ),
  atendente: (play, big) => (
    <>
      <path className="ic-c" d="M12 14h24a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4H22l-10 8v-8a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" />
      {[17, 24, 31].map((x, i) => (
        <motion.circle key={x} className="ic-a ic-sem-linha" cx={x} cy="26" r="3" {...play({ y: [0, -4, 0] }, { duration: 0.4, delay: i * 0.12 })} />
      ))}
      <path d="M7 24C5 10 14 4 24 4s19 6 17 20" />
      <rect className="ic-a" x="3" y="20" width="7" height="12" rx="3" />
      <rect className="ic-a" x="38" y="20" width="7" height="12" rx="3" />
      {big && <path className="ic-fio" d="M42 32c0 6-4 9-10 9" />}
    </>
  ),
  caixa: (play, big) => (
    <>
      <path className="ic-c" d="M10 22V4l3 2 3-2 3 2 3-2v18z" />
      {big && <path className="ic-fio" d="M13 11h6M13 16h6" />}
      <path d="M35 14v8" />
      <rect className="ic-b" x="27" y="6" width="16" height="9" rx="2" />
      <motion.g {...play({ y: [0, 4, 4, 0] }, { duration: 0.9, times: [0, 0.3, 0.7, 1] })}>
        <rect className="ic-a" x="5" y="33" width="38" height="10" rx="2" />
        <path d="M20 38h8" />
      </motion.g>
      <path className="ic-b" d="M9 21h30l4 13H5z" />
      {big && <path d="M15 26h.1M21 26h.1M27 26h.1M33 26h.1M15 30h.1M21 30h.1M27 30h.1M33 30h.1" />}
    </>
  ),
  financeiro: (play, big) => (
    <>
      <rect className="ic-b" x="9" y="31" width="7" height="12" rx="1" />
      <rect className="ic-a" x="19" y="25" width="7" height="18" rx="1" />
      {big && <rect className="ic-b" x="29" y="29" width="6" height="14" rx="1" />}
      <path d="M4 5v38h24" />
      <motion.g {...play({ y: [4, -2, 0] })}>
        <motion.path d="M10 22l9-9 6 5 14-13" {...play({ pathLength: [0, 1] })} />
        <path d="M32 5h7v7" />
      </motion.g>
      <circle className="ic-b" cx="36" cy="35" r="10" />
      <path d="M39 31.500c-2-2-6-1.500-6 1s6 2 6 5-4 3-6 1M36 28.500v13" />
    </>
  ),
  integracoes: (play) => (
    <>
      <motion.path className="ic-b" d="M4 23h7c-3-9 12-9 9 0h5v6c9-3 9 12 0 9v6H4z" {...play({ x: [-4, 1, 0], y: [4, -1, 0] }, { duration: 0.55 })} />
      <motion.path className="ic-a" d="M25 4h20v21h-6c3 9-12 9-9 0h-5v-6c9 3 9-12 0-9z" {...play({ x: [4, -1, 0], y: [-4, 1, 0] }, { duration: 0.55 })} />
    </>
  ),
  configuracoes: (play) => (
    <>
      <motion.g {...play({ rotate: [0, 90] }, { duration: 0.7 })}>
        <path className="ic-a" d={gear(18, 29, 16)} />
        <circle className="ic-c" cx="18" cy="29" r="5" />
      </motion.g>
      <motion.g {...play({ rotate: [0, -135] }, { duration: 0.7 })}>
        <path className="ic-b" d={gear(37, 12, 10)} />
        <circle className="ic-c" cx="37" cy="12" r="2.8" />
      </motion.g>
    </>
  ),
  mais: (play) => (
    <>
      {[[7, 7, "ic-a"], [27, 7, "ic-b"], [7, 27, "ic-b"], [27, 27, "ic-a"]].map(([x, y, c], i) => (
        <motion.rect key={i} className={c as string} x={x} y={y} width="14" height="14" rx="4" {...play({ scale: [1, 0.7, 1] }, { duration: 0.35, delay: i * 0.07 })} />
      ))}
    </>
  ),
};

export function AreaIcon({ name, size = 22, active = false }: { name: AreaIconName; size?: number; active?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [run, setRun] = useState(0);
  const still = useReducedMotion();

  useEffect(() => {
    if (still) return;
    const go = () => setRun((n) => n + 1);
    if (active) go();
    const host = ref.current?.closest("a, button");
    host?.addEventListener("pointerenter", go);
    host?.addEventListener("focus", go);
    return () => {
      host?.removeEventListener("pointerenter", go);
      host?.removeEventListener("focus", go);
    };
  }, [still, active]);

  const play: Play = (keyframes, extra) =>
    run && !still ? { animate: keyframes, transition: { duration: 0.6, ease: "easeInOut", ...extra } } : {};
  const big = size >= 40;

  return (
    <svg ref={ref} className={big ? "area-icon area-icon--big" : "area-icon"} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {/* a chave nova remonta o desenho e toca a animação de novo */}
      <g key={run}>{ART[name](play, big)}</g>
    </svg>
  );
}
