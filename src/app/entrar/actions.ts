"use server";

import { redirect } from "next/navigation";
import { getCurrentStore } from "@/lib/data";
import { emailOn } from "@/lib/email";
import { passwordProblem } from "@/lib/password";
import { destino, safePath } from "@/lib/auth-paths";
import { homeOf } from "@/lib/roles";
import { emailProven, reqInfo } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loginBlocked, logAccess, memberFor } from "@/lib/team";

export interface FormState {
  erro?: string;
  ok?: string;
  email?: string;
}

const captcha = (form: FormData) => {
  const t = form.get("cf-turnstile-response");
  return typeof t === "string" && t ? t : undefined;
};

export async function entrar(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha.", email };
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "O login ainda não está configurado nesta loja.", email };
  const store = await getCurrentStore();
  const info = await reqInfo();

  if (await loginBlocked(email, info.ip)) {
    await logAccess({ storeSlug: store.slug, email, action: "login_bloqueado", ip: info.ip, userAgent: info.userAgent });
    return { erro: "Muitas tentativas erradas. Por segurança, aguarde 15 minutos ou use Esqueci minha senha.", email };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha, options: { captchaToken: captcha(form) } });
  if (error || !data.user) {
    const msg = error?.message.toLowerCase() ?? "";
    if (msg.includes("captcha")) return { erro: "Confirme que você não é um robô e tente de novo.", email };
    await logAccess({ storeSlug: store.slug, email, action: "login_falhou", ip: info.ip, userAgent: info.userAgent });
    if (msg.includes("not confirmed")) return { erro: "Confirme o seu e-mail pelo link que o Supabase mandou e entre de novo.", email };
    return { erro: "E-mail ou senha não conferem.", email };
  }

  const member = await memberFor(store.slug, { id: data.user.id, email: data.user.email, emailConfirmed: emailProven(data.user) });
  if (!member) {
    await logAccess({ storeSlug: store.slug, userId: data.user.id, email, action: "sem_acesso", ip: info.ip, userAgent: info.userAgent });
    await supabase.auth.signOut({ scope: "local" });
    return { erro: "Esta conta não faz parte da equipe desta loja. Peça um convite ao Administrador.", email };
  }
  await logAccess({ storeSlug: store.slug, userId: data.user.id, email, action: "login", detail: member.role, ip: info.ip, userAgent: info.userAgent });
  const volta = String(form.get("volta") ?? "");
  if (member.role === "admin") redirect(`/entrar/2etapas?volta=${encodeURIComponent(safePath(volta))}`);
  redirect(destino(member.role, volta));
}

/** Entrar com Google. O convite (se houver) segue junto para o retorno. */
export async function entrarGoogle(form: FormData) {
  const supabase = await supabaseServer();
  if (!supabase) redirect("/entrar?erro=indisponivel");
  const { origin } = await reqInfo();
  const next = safePath(String(form.get("volta") ?? ""));
  const convite = String(form.get("convite") ?? "");
  const back = new URL("/auth/callback", origin);
  if (next) back.searchParams.set("next", next);
  if (convite) back.searchParams.set("convite", convite);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: back.toString(), skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) redirect(convite ? `/convite/${convite}?erro=google` : "/entrar?erro=google");
  redirect(data.url);
}

export async function sair() {
  const supabase = await supabaseServer();
  if (supabase) {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const store = await getCurrentStore();
      const info = await reqInfo();
      await logAccess({ storeSlug: store.slug, userId: data.user.id, email: data.user.email, action: "saiu", ip: info.ip, userAgent: info.userAgent });
    }
    await supabase.auth.signOut({ scope: "local" });
  }
  redirect("/entrar");
}

/** Sempre responde igual, tenha ou não conta: não revela quem está cadastrado. */
export async function esqueci(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { erro: "Informe um e-mail válido.", email };
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "O login ainda não está configurado nesta loja.", email };
  const { origin, ip, userAgent } = await reqInfo();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/entrar/nova-senha")}`,
    captchaToken: captcha(form),
  });
  if (error?.message.toLowerCase().includes("captcha")) return { erro: "Confirme que você não é um robô e tente de novo.", email };
  if (error?.status === 429 || /rate limit/i.test(error?.message ?? "")) return { erro: emailOn() ? "Muitos pedidos de troca de senha. Aguarde alguns minutos." : "O limite de 2 e-mails por hora foi atingido. Espere 1 hora e peça de novo.", email };
  if (error) {
    // o servidor de e-mail padrão do Supabase só entrega para a equipe do projeto e manda pouquíssimos por hora
    console.error("esqueci", error.status, error.message);
    const store = await getCurrentStore();
    await logAccess({ storeSlug: store.slug, email, action: "senha_esqueci", detail: `falhou: ${error.message}`.slice(0, 200), ip, userAgent });
    return { erro: "Não conseguimos mandar o e-mail agora. Avise o Administrador da loja: o envio de e-mails do login precisa de ajuste.", email };
  }
  const store = await getCurrentStore();
  await logAccess({ storeSlug: store.slug, email, action: "senha_esqueci", ip, userAgent });
  // enquanto o login usa o envio padrão do Supabase, só saem 2 e-mails por hora para o projeto inteiro
  const limite = emailOn() ? "" : " Atenção: por enquanto o envio é limitado a 2 e-mails por hora. Se não chegar, espere 1 hora antes de pedir de novo.";
  return { ok: `Se esse e-mail for da equipe, chega em instantes um link para criar uma nova senha. Confira também o spam.${limite}`, email };
}

export async function novaSenha(_prev: FormState, form: FormData): Promise<FormState> {
  const supabase = await supabaseServer();
  if (!supabase) return { erro: "O login ainda não está configurado nesta loja." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { erro: "O link venceu. Peça um novo em Esqueci minha senha." };
  const senha = String(form.get("senha") ?? "");
  if (senha !== String(form.get("confirma") ?? "")) return { erro: "As duas senhas não são iguais." };
  const problem = await passwordProblem(senha, data.user.email);
  if (problem) return { erro: problem };
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    if (/aal2|mfa|reauth/i.test(error.message)) redirect(`/entrar/2etapas?volta=${encodeURIComponent("/entrar/nova-senha")}`);
    if (/same|different/i.test(error.message)) return { erro: "A nova senha precisa ser diferente da anterior." };
    return { erro: "Não foi possível trocar a senha. Peça um novo link." };
  }
  const store = await getCurrentStore();
  const info = await reqInfo();
  await logAccess({ storeSlug: store.slug, userId: data.user.id, email: data.user.email, action: "senha_trocada", ip: info.ip, userAgent: info.userAgent });
  // encerra as outras sessões abertas com a senha antiga
  await supabase.auth.signOut({ scope: "others" });
  const member = await memberFor(store.slug, { id: data.user.id, email: data.user.email, emailConfirmed: emailProven(data.user) });
  if (!member) redirect("/entrar/sem-acesso");
  if (member.role === "admin") redirect("/entrar/2etapas");
  redirect(homeOf(member.role));
}
