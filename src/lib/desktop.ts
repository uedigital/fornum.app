"use client";

// Fornum para computador: o app mostra o WhatsApp Web ao lado do painel e expõe window.fornumDesktop.

import { useSyncExternalStore, type MouseEvent } from "react";
import { waNumber } from "@/lib/whatsapp/phone";

declare global {
  interface Window {
    fornumDesktop?: { version: string; openWhatsApp(phone: string): void };
  }
}

export const useDesktop = () => useSyncExternalStore(() => () => {}, () => !!window.fornumDesktop, () => false);

/** No app, o link do WhatsApp abre no WhatsApp ao lado (e a mensagem pronta vai para a área de transferência). */
export function openOnDesktop(e: MouseEvent, phone: string, text?: string) {
  const app = window.fornumDesktop;
  if (!app) return;
  e.preventDefault();
  if (text) navigator.clipboard?.writeText(text).catch(() => undefined);
  app.openWhatsApp(waNumber(phone) ?? phone.replace(/\D/g, ""));
}
