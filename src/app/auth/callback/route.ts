import { NextResponse, type NextRequest } from "next/server";
import { destino, safePath } from "@/lib/auth-paths";
import { getCurrentStore } from "@/lib/data";
import { emailProven, reqInfo } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { acceptInvite, logAccess, memberFor } from "@/lib/team";

/** Volta do Google e do link de nova senha: troca o código pela sessão e decide para onde ir. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  const code = url.searchParams.get("code");
  const next = safePath(url.searchParams.get("next"));
  const convite = url.searchParams.get("convite") ?? "";
  const supabase = await supabaseServer();
  if (!supabase || !code) return go("/entrar?erro=link");
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return go(convite ? `/convite/${convite}?erro=google` : "/entrar?erro=link");
  const user = data.user;
  const store = await getCurrentStore();
  const info = await reqInfo();

  if (convite) {
    const r = await acceptInvite(convite, user);
    if ("erro" in r) {
      await supabase.auth.signOut({ scope: "local" });
      return go(`/convite/${convite}?erro=${encodeURIComponent(r.erro)}`);
    }
  }
  // link de nova senha: vai direto para a troca
  if (next === "/entrar/nova-senha") return go(next);

  const member = await memberFor(store.slug, { id: user.id, email: user.email, emailConfirmed: emailProven(user) });
  if (!member) {
    await logAccess({ storeSlug: store.slug, userId: user.id, email: user.email, action: "sem_acesso", detail: "google", ip: info.ip, userAgent: info.userAgent });
    await supabase.auth.signOut({ scope: "local" });
    return go("/entrar?erro=sem_convite");
  }
  await logAccess({ storeSlug: store.slug, userId: user.id, email: user.email, action: "login_google", detail: member.role, ip: info.ip, userAgent: info.userAgent });
  const after = convite ? "/convite/pronto" : next;
  if (member.role === "admin") return go(`/entrar/2etapas?volta=${encodeURIComponent(after)}`);
  return go(convite ? "/convite/pronto" : destino(member.role, after));
}
