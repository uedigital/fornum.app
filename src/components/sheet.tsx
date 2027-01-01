"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { IconX } from "@/components/icons";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  /** vai para o body: dentro de um formulário ou de outro dialog, a folha não herda envio nem layout */
  portal?: boolean;
  /** o foco cai na própria folha, e não no botão Fechar */
  focusSelf?: boolean;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}

/** Folha que sobe de baixo no celular (dialog nativo, fecha com Esc e clique fora). */
export function Sheet({ open, onClose, title, children, footer, className, portal, focusSelf, onKeyDown }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      if (focusSelf) d.focus();
    }
    if (!open && d.open) d.close();
    // a rota anterior fica guardada escondida ao navegar; o dialog modal não pode ficar aberto lá
    return () => {
      if (d.open) d.close();
    };
  }, [open, focusSelf]);
  const dialog = (
    <dialog
      ref={ref}
      className={className ? `sheet ${className}` : "sheet"}
      tabIndex={focusSelf ? -1 : undefined}
      // o evento "close" chega atrasado e sobe pela árvore do React: só vale o desta folha, ainda fechada
      onClose={(e) => e.target === e.currentTarget && !e.currentTarget.open && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
      onKeyDown={onKeyDown}
      aria-label={title}
    >
      <div className="sheet-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
          <IconX size={18} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </dialog>
  );
  // portal só em folha aberta por clique (no servidor não há body)
  return portal ? createPortal(dialog, document.body) : dialog;
}
