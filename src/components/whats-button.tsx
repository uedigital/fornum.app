"use client";

import { createContext, useContext } from "react";
import { openOnDesktop, useDesktop } from "@/lib/desktop";
import type { InboxContact } from "@/lib/whatsapp/types";
import { phoneKey, waNumber } from "@/lib/whatsapp/phone";
import { IconWhatsApp } from "./icons";

/** Com a API oficial conectada: as conversas do Fornum e como abrir uma delas. Sem isso, o botão vai para o wa.me. */
export const WhatsContext = createContext<{ contacts?: InboxContact[]; onChat?: (id: number) => void }>({});

/** "Abrir no WhatsApp", só para número válido. `compact` mostra só o ícone. */
export function WhatsButton({ phone, name, compact, className = "" }: { phone?: string | null; name?: string; compact?: boolean; className?: string }) {
  const { contacts, onChat } = useContext(WhatsContext);
  const desktop = useDesktop();
  const number = phone ? waNumber(phone) : null;
  if (!number) return null;
  const label = `Abrir no WhatsApp${name ? `: ${name}` : ""}`;
  const props = { className: `btn btn--sm whats-btn${compact ? " whats-btn--icon" : ""} ${className}`, title: label, "aria-label": compact ? label : undefined };
  const inside = (
    <>
      <IconWhatsApp size={compact ? 15 : 14} />
      {!compact && "Abrir no WhatsApp"}
    </>
  );
  // conversa que já existe no Fornum abre no painel; número que nunca escreveu não tem conversa lá.
  // No Fornum para computador o WhatsApp Web já está ao lado: segue abrindo nele
  const contact = !desktop && onChat && contacts?.find((c) => phoneKey(c.phone) === phoneKey(number));
  if (contact) return <button type="button" {...props} onClick={() => onChat(contact.id)}>{inside}</button>;
  return <a {...props} href={`https://wa.me/${number}`} target="_blank" rel="noreferrer" onClick={(e) => openOnDesktop(e, number)}>{inside}</a>;
}
