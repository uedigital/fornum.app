import { canOpen, homeOf, type Role } from "@/lib/roles";

/** Só volta para dentro do Fornum, nunca para outro site. */
export const safePath = (v: FormDataEntryValue | string | null | undefined) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "";
};

/** Para onde vai depois de entrar: o pedido, se o nível abre; senão a tela inicial do nível. */
export function destino(role: Role, volta: string | null | undefined) {
  const v = safePath(volta);
  return v && canOpen(role, v.split("?")[0]) ? v : homeOf(role);
}
