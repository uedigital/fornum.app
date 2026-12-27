// Quem está usando o painel agora. Só no servidor.

import { headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { getCurrentStore } from "@/lib/data";
import { supabaseServer } from "@/lib/supabase/server";
import { memberFor, type Member } from "@/lib/team";
import type { Role } from "@/lib/roles";

/** E-mail comprovado: entrou pelo Google ou confirmou o e-mail. */
export const emailProven = (u: User) => !!u.email_confirmed_at || (u.identities ?? []).some((i) => i.provider === "google");

export async function reqInfo() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "https";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
    userAgent: h.get("user-agent"),
    origin: `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : proto}://${host}`,
  };
}

export interface Session {
  user: User;
  member: Member;
  aal: "aal1" | "aal2";
  hasTotp: boolean;
  storeSlug: string;
}

/** Sessão completa (conta, nível e se passou pela 2ª etapa). null se não entrou ou não é da equipe. */
export async function currentSession(): Promise<Session | null> {
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const store = await getCurrentStore();
  const member = await memberFor(store.slug, { id: data.user.id, email: data.user.email, emailConfirmed: emailProven(data.user) });
  if (!member) return null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasTotp = (data.user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
  return { user: data.user, member, aal: aal?.currentLevel === "aal2" ? "aal2" : "aal1", hasTotp, storeSlug: store.slug };
}

/** Para ações do servidor: exige um dos níveis (e a 2ª etapa, se for Administrador). */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const s = await currentSession();
  if (!s || !roles.includes(s.member.role) || (s.member.role === "admin" && s.aal !== "aal2")) throw new Error("Sem permissão para esta ação.");
  return s;
}
