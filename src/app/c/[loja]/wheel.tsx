// Roda da roleta de prêmios: a mesma no cardápio e na demonstração da página de vendas.
import "./wheel.css";

const point = (deg: number, r: number) => [100 + r * Math.sin((deg * Math.PI) / 180), 100 - r * Math.cos((deg * Math.PI) / 180)];
const TONES = ["a", "b", "c"];
const BULBS = 20;
const TEXT_OUT = 78; // ponta de fora do nome, abaixo do ponteiro
const TEXT_IN = 21; // o nome não passa daqui, para não bater no miolo
const LINE = 1.02;

/** Largura aproximada em "em" (maiúsculas, peso 800), com folga para o contorno. */
const ems = (text: string) => [...text].reduce((t, c) => t + (" ,.I1".includes(c) ? 0.4 : "MW%".includes(c) ? 1.05 : 0.75), 0);

/** Escolhe 1 ou 2 linhas e o maior tamanho em que o nome cabe na fatia, sem passar da borda nem do miolo. */
function fit(label: string, seg: number) {
  const words = label.toLocaleUpperCase("pt-BR").split(" ");
  // "R$" nunca fica sozinho numa linha
  if (words[0] === "R$" && words.length > 1) words.splice(0, 2, `R$\u00a0${words[1]}`);
  const options = [[words.join(" ")], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])];
  const spread = 2 * Math.sin((Math.min(seg, 180) * Math.PI) / 360);
  return options
    .map((lines) => {
      const wide = Math.max(...lines.map(ems));
      const tall = lines.length * LINE;
      // a fatia é mais estreita na ponta de dentro do texto: tall * size <= spread * (TEXT_OUT - wide * size) - folga
      const size = Math.min(15, (TEXT_OUT - TEXT_IN) / wide, (spread * TEXT_OUT - 2.5) / (tall + spread * wide));
      return { lines, size };
    })
    .reduce((best, o) => (o.size > best.size ? o : best));
}

/** Parque de diversões: aro de lâmpadas e fatias vermelhas, verdes e amarelas, todas do mesmo tamanho; a chance é do sorteio. */
export function Wheel({ slices, turn = 0, spinning = false, winner = null }: { slices: string[]; turn?: number; spinning?: boolean; winner?: number | null }) {
  const n = slices.length;
  const seg = 360 / n;
  const wedge = (i: number) => {
    const [x1, y1] = point(i * seg, 85);
    const [x2, y2] = point((i + 1) * seg, 85);
    return `M100 100 L${x1} ${y1} A85 85 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
  };
  return (
    <svg className={spinning ? "cx-wheel cx-wheel--spinning" : "cx-wheel"} viewBox="0 0 200 200" role="img" aria-label={slices[0] ? `Roleta com os prêmios: ${slices.join(", ")}` : "Roleta"}>
      <circle cx="100" cy="100" r="99" className="cx-wheel-rim" />
      <circle cx="100" cy="100" r="86.5" className="cx-wheel-gold" />
      <g className="cx-wheel-turn" style={{ transform: `rotate(${turn}deg)` }}>
        {slices.map((label, i) => {
          // três cores; com 4, 7 ou 10 fatias a última troca de cor para não repetir na emenda
          const tone = i === n - 1 && n % 3 === 1 ? TONES[1] : TONES[i % 3];
          const text = label ? fit(label, seg) : null;
          return (
            <g key={i} className={`cx-wheel-${tone}`}>
              <path d={wedge(i)} />
              {text && (
                <text textAnchor="end" dominantBaseline="central" fontSize={text.size} transform={`rotate(${(i + 0.5) * seg - 90} 100 100)`}>
                  {text.lines.map((line, l) => (
                    <tspan key={l} x={100 + TEXT_OUT} y={100 + (l - (text.lines.length - 1) / 2) * text.size * LINE}>{line}</tspan>
                  ))}
                </text>
              )}
            </g>
          );
        })}
        {winner !== null && <path d={wedge(winner)} className="cx-wheel-winner" />}
      </g>
      {Array.from({ length: BULBS }, (_, i) => {
        const [cx, cy] = point((i + 0.5) * (360 / BULBS), 92.8);
        return (
          <g key={i} className="cx-bulb">
            <circle cx={cx} cy={cy} r="3.4" className="cx-bulb-off" />
            <g className="cx-bulb-on">
              <circle cx={cx} cy={cy} r="5.8" className="cx-bulb-halo" />
              <circle cx={cx} cy={cy} r="3.4" />
            </g>
          </g>
        );
      })}
      <circle cx="100" cy="100" r="15" className="cx-wheel-hub" />
      <circle cx="100" cy="100" r="6" className="cx-wheel-cap" />
      <path d="M90 2 L110 2 L100 21 Z" className="cx-wheel-pin" />
    </svg>
  );
}
