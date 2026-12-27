"use server";

import { redirect } from "next/navigation";
import { destino } from "@/lib/auth-paths";
import { getCurrentStore } from "@/lib/data";
import { emailProven, reqInfo } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { logAccess, memberFor } from "@/lib/team";

export interface Enroll {
  factorId?: string;
  qr?: string;
  secret?: string;
  erro?: string;
}

/** Começa o cadastro do app autenticador: apaga tentativas antigas não confirmadas e gera um QR novo. */
export async function iniciarCadastro(): Promise<Enroll> {
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "Login não configurado." };
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return { erro: "Sua sessão terminou. Entre de novo." };
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Fornum ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { erro: "Não foi possível gerar o QR code. Tente de novo." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export interface CodeState {
  erro?: string;
}

/** Confere o código de 6 dígitos (cadastro novo ou entrada do dia a dia) e sobe a sessão para a 2ª etapa. */
export async function confirmarCodigo(_prev: CodeState, form: FormData): Promise<CodeState> {
  const code = String(form.get("codigo") ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { erro: "Digite os 6 números que aparecem no app autenticador." };
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "Login não configurado." };
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return { erro: "Sua sessão terminou. Entre de novo." };
  const store = await getCurrentStore();
  const info = await reqInfo();
  let factorId = String(form.get("factorId") ?? "");
  const novo = factorId !== "";
  if (!factorId) {
    const { data } = await supabase.auth.mfa.listFactors();
    factorId = data?.totp.find((f) => f.status === "verified")?.id ?? "";
  }
  if (!factorId) return { erro: "Nenhum app autenticador cadastrado. Recarregue a página." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) {
    await logAccess({ storeSlug: store.slug, userId: u.user.id, email: u.user.email, action: "2etapas_falhou", ip: info.ip, userAgent: info.userAgent });
    return { erro: "Código errado ou vencido. Confira o horário do celular e use o código atual." };
  }
  await logAccess({ storeSlug: store.slug, userId: u.user.id, email: u.user.email, action: novo ? "2etapas_ativada" : "2etapas_ok", ip: info.ip, userAgent: info.userAgent });
  const member = await memberFor(store.slug, { id: u.user.id, email: u.user.email, emailConfirmed: emailProven(u.user) });
  if (!member) redirect("/entrar/sem-acesso");
  redirect(destino(member.role, String(form.get("volta") ?? "")));
}
