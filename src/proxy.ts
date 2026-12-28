import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { canOpen, H_EMAIL, H_ROLE, homeOf } from "@/lib/roles";
import { authRequired, supabaseEnv } from "@/lib/supabase/env";
import { memberFor } from "@/lib/team";

/**
 * Painel, cozinha, lista de pedidos e equipe só com login e no nível certo:
 * Administrador (com 2ª etapa), Gerente e Cozinha. O cardápio, o pagamento,
 * o envio de pedido e o link do motoboy continuam abertos. O índice de telas
 * (a página inicial) é só do Administrador.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // o cliente manda o pedido com pagamento na entrega por aqui
  if (pathname === "/api/pedidos" && req.method === "POST") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const deny = (status: number, erro: string, to: string) => {
    if (isApi) return NextResponse.json({ erro }, { status });
    const url = req.nextUrl.clone();
    const [p, q] = to.split("?");
    url.pathname = p;
    url.search = q ? `?${q}` : "";
    return NextResponse.redirect(url);
  };

  const env = supabaseEnv();
  if (!env) {
    if (!authRequired()) return NextResponse.next();
    return isApi ? NextResponse.json({ erro: "login_indisponivel" }, { status: 503 }) : new NextResponse("Login ainda não configurado.", { status: 503 });
  }

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  const volta = encodeURIComponent(pathname + search);
  if (!user) return deny(401, "entre_no_painel", `/entrar?volta=${volta}`);

  const store = await getCurrentStore();
  const proven = !!user.email_confirmed_at || (user.identities ?? []).some((i) => i.provider === "google");
  const member = await memberFor(store.slug, { id: user.id, email: user.email, emailConfirmed: proven });
  if (!member) return deny(403, "sem_acesso", "/entrar/sem-acesso");

  if (member.role === "admin") {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") return deny(401, "2etapas", `/entrar/2etapas?volta=${volta}`);
  }
  if (!canOpen(member.role, pathname)) return deny(403, "sem_permissao", homeOf(member.role));

  // as telas e rotas leem o nível daqui (sobrescreve qualquer cabeçalho vindo de fora)
  const h = new Headers(req.headers);
  h.set(H_ROLE, member.role);
  h.set(H_EMAIL, member.email);
  const out = NextResponse.next({ request: { headers: h } });
  for (const c of res.cookies.getAll()) out.cookies.set(c);
  return out;
}

export const config = {
  matcher: ["/", "/loja/:path*", "/cozinha", "/cozinha/:path*", "/api/pedidos", "/api/pedidos/:path*", "/api/equipe/:path*", "/api/cardapio"],
};
