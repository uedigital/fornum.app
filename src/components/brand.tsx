/** Símbolo aprovado: arco do forno com chaminé e soleira. */
export function FornumSymbol({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg
      viewBox="0 40 132 116"
      width={size}
      height={(size * 116) / 132}
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path d="M6 124 L6 108 A60 44 0 0 1 126 108 L126 124 L100 124 L100 108 A34 22 0 0 0 32 108 L32 124 Z" />
      <rect x="56" y="44" width="20" height="26" rx="2" />
      <rect x="0" y="132" width="132" height="20" rx="2" />
    </svg>
  );
}

/** "fornum" com o respiro extra entre r e n. */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      for<span className="rn">num</span>
    </span>
  );
}
