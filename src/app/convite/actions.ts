"use server";

import { redirect } from "next/navigation";
import { getCurrentStore } from "@/lib/data";
import { passwordProblem } from "@/lib/password";
import { reqInfo } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { acceptInvite, findInvite, logAccess } from "@/lib/team";
import { verifyTurnstile } from "@/lib/turnstile";

export interface InviteState {
  erro?: string;
  /** volta preenchido depois de um erro (o React limpa o formulário a cada envio) */
  nome?: string;
}

/** Última etapa do convite com senha: cria a conta, aceita o convite e já entra. */
export async function aceitarComSenha(_prev: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  const nome = String(form.get("nome") ?? "").trim().slice(0, 80);
  const senha = String(form.get("senha") ?? "");
  const info = await reqInfo();
  const fail = (erro: string): InviteState => ({ erro, nome });
  if (!(await verifyTurnstile(form.get("cf-turnstile-response"), info.ip))) return fail("Confirme que você não é um robô e tente de novo.");
  const inv = await findInvite(token);
  if (!inv) return fail("Este convite venceu ou já foi usado. Peça um novo ao Administrador.");
  if (nome.length < 2) return fail("Informe o seu nome.");
  if (senha !== String(form.get("confirma") ?? "")) return fail("As duas senhas não são iguais.");
  const problem = await passwordProblem(senha, inv.email);
  if (problem) return fail(problem);

  const admin = supabaseAdmin();
  const supabase = await supabaseServer();
  if (!admin || !supabase) return fail("O cadastro ainda não está configurado nesta loja.");
  // o link do convite é o segredo: a conta nasce com o e-mail confirmado
  const { data, error } = await admin.auth.admin.createUser({ email: inv.email, password: senha, email_confirm: true, user_metadata: { name: nome } });
  if (error || !data.user) {
    if (/already|registered|exists/i.test(error?.message ?? "")) return fail(`${inv.email} já tem conta no Fornum. Entre com ela na tela Entrar e o convite é aceito na hora.`);
    return fail("Não foi possível criar a conta. Tente de novo.");
  }
  const r = await acceptInvite(token, data.user, nome);
  if ("erro" in r) return fail(r.erro);
  const { error: e2 } = await supabase.auth.signInWithPassword({ email: inv.email, password: senha });
  if (e2) redirect("/entrar");
  const store = await getCurrentStore();
  await logAccess({ storeSlug: store.slug, userId: data.user.id, email: inv.email, action: "login", detail: `${inv.role} (convite)`, ip: info.ip, userAgent: info.userAgent });
  if (inv.role === "admin") redirect(`/entrar/2etapas?volta=${encodeURIComponent("/convite/pronto")}`);
  redirect("/convite/pronto");
}
