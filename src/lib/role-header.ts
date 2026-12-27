// Nível de quem abriu a tela, gravado pelo proxy. Só no servidor, dentro de Suspense.

import { headers } from "next/headers";
import { H_EMAIL, H_ROLE, isRole, type Role } from "@/lib/roles";
import { authRequired, supabaseEnv } from "@/lib/supabase/env";

export async function getRole(): Promise<Role> {
  const h = await headers();
  const r = h.get(H_ROLE);
  if (isRole(r)) return r;
  // sem login configurado (só rodando local) a tela abre como Administrador
  return !supabaseEnv() && !authRequired() ? "admin" : "cozinha";
}

export async function getEmail(): Promise<string | null> {
  return (await headers()).get(H_EMAIL);
}
