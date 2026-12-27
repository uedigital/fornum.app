"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { allowedEmail } from "@/lib/supabase/env";

export interface LoginState {
  erro?: string;
  email?: string;
}

/** Só volta para dentro do Fornum, nunca para outro site. */
const safeBack = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/loja/pedidos";
};

export async function entrar(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha.", email };
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "O login ainda não está configurado nesta loja.", email };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error || !data.user) {
    return { erro: error?.message.toLowerCase().includes("not confirmed") ? "Esta conta ainda não foi confirmada no Supabase." : "E-mail ou senha não conferem.", email };
  }
  if (!allowedEmail(data.user.email)) {
    await supabase.auth.signOut();
    return { erro: "Esta conta não tem acesso ao painel desta loja.", email };
  }
  redirect(safeBack(form.get("volta")));
}

export async function sair() {
  const supabase = await supabaseServer();
  await supabase?.auth.signOut();
  redirect("/entrar");
}
