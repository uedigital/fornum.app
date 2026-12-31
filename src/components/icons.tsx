// Ícones de traço simples, 24x24, herdam a cor do texto.
type P = { size?: number; className?: string };

function base(children: React.ReactNode, { size = 16, className }: P) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export const IconPlus = (p: P) => base(<path d="M12 5v14M5 12h14" />, p);
export const IconCheck = (p: P) => base(<path d="M5 12.5l4.5 4.5L19 7.5" />, p);
export const IconClock = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, p);
export const IconAlert = (p: P) => base(<><path d="M12 3l10 18H2z" /><path d="M12 10v4M12 17.5v.5" /></>, p);
export const IconInfo = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>, p);
export const IconSearch = (p: P) => base(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>, p);
export const IconX = (p: P) => base(<path d="M6 6l12 12M18 6L6 18" />, p);
export const IconChevron = (p: P) => base(<path d="M9 6l6 6-6 6" />, p);
export const IconBack = (p: P) => base(<path d="M15 6l-6 6 6 6" />, p);
export const IconCopy = (p: P) => base(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3" /></>, p);
export const IconUpload = (p: P) => base(<><path d="M12 15V4M7 9l5-5 5 5" /><path d="M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4" /></>, p);
export const IconPlay = (p: P) => base(<path d="M7 5v14l12-7z" />, p);
export const IconPause = (p: P) => base(<path d="M8 5v14M16 5v14" />, p);
export const IconBag = (p: P) => base(<><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 016 0v2" /></>, p);
export const IconGrip = (p: P) => base(<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />, p);
export const IconImage = (p: P) => base(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 6" /></>, p);

export const IconWhatsApp = (p: P) =>
  base(
    <>
      <path d="M3 21l1.65-4.2A9 9 0 1 1 8 19.9L3 21z" />
      <path d="M9 8.5c-.3 3 3.5 6.8 6.5 6.5l1-1.5-2.2-1.1-.9 1c-1.3-.5-2.3-1.5-2.8-2.8l1-.9L10.500 7.500 9 8.500z" />
    </>,
    p,
  );
