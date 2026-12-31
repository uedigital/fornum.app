/** Atalho de teclado escrito no botão. Some no toque e em tela estreita (CSS); o leitor de tela usa aria-keyshortcuts. */
export const Kbd = ({ children }: { children: string }) => <kbd className="kbd" aria-hidden="true">{children}</kbd>;

/** A tecla foi apertada num campo de digitação: atalho de uma letra não vale. */
export const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
