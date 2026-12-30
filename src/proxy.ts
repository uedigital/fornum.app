import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { canOpen, H_EMAIL, H_ROLE, homeOf } from "@/lib/roles";
import { authRequired, supabaseEnv } from "@/lib/supabase/env";
import { memberFor } from "@/lib/team";
import { RESERVED } from "@/lib/short-link";

/**
 * Painel, cozinha, lista de pedidos e equipe só com login e no nível certo:
 * Administrador (com 2ª etapa), Gerente e Cozinha. O cardápio, o pagamento,
 * o envio de pedido e o link do motoboy continuam abertos. A raiz do domínio principal
 * é a página de vendas do Fornum; o índice de telas (/loja/telas) é só do Administrador.
 */
/** Loja pelo subdomínio (minha-loja.fornum.com.br), quando FORNUM_DOMAIN está configurado. */
function storeFromHost(host: string | null): string | null {
  const base = (process.env.FORNUM_DOMAIN ?? "").toLowerCase();
  const h = (host ?? "").toLowerCase().split(":")[0];
  if (!base || !h.endsWith(`.${base}`)) return null;
  const sub = h.slice(0, -(base.length + 1));
  return /^[a-z0-9-]{2,40}$/.test(sub) && sub !== "www" ? sub : null;
}

export async function proxy(req: NextRequest) {
  try {
    return await guard(req);
  } catch (e) {
    // falha passageira (banco ou login acordando): mensagem clara no lugar de "Internal Server Error"
    console.error("[proxy]", e);
    if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ erro: "Instabilidade momentânea. Tente de novo." }, { status: 503 });
    return new NextResponse(
      `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fornum</title><body style="font-family:system-ui,sans-serif;padding:32px;color:#3e1c13"><h1 style="font-size:20px">Instabilidade momentânea</h1><p>O sistema não respondeu a tempo. Recarregue a página em alguns segundos.</p><p><a href="">Recarregar</a></p></body></html>`,
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "5" } },
    );
  }
}

async function guard(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // endereço curto do cardápio: minha-loja.fornum.com.br/cardapio (ou /cardapio no domínio principal)
  const sub = storeFromHost(req.headers.get("host"));
  // sacola montada pelo atendente (minha-loja.fornum.com.br/s/<id>): público, sem login
  if (pathname.startsWith("/s/")) {
    const bag = /^\/s\/([a-z0-9]{6,20})\/?$/.exec(pathname)?.[1];
    if (!sub || !bag) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = `/s/${sub}/${bag}`;
    const h = new Headers(req.headers);
    h.set("x-fornum-sub", sub);
    return NextResponse.rewrite(url, { request: { headers: h } });
  }
  // um nome só depois da barra: link curto de produto (minha-loja.fornum.com.br/calabresa) ou a página da bio
  const one = /^\/([a-z0-9-]{1,40})\/?$/i.exec(pathname)?.[1]?.toLowerCase();
  if (one && !["loja", "cozinha", "cardapio"].includes(one)) {
    if (!sub) return NextResponse.next();
    const url = req.nextUrl.clone();
    if (one === "bio") { url.pathname = `/b/${sub}`; return NextResponse.rewrite(url); }
    if (RESERVED.has(one)) return NextResponse.next();
    url.pathname = `/l/${sub}/${one}`;
    const h = new Headers(req.headers);
    h.set("x-fornum-sub", sub);
    return NextResponse.rewrite(url, { request: { headers: h } });
  }
  if (pathname === "/cardapio" || pathname.startsWith("/cardapio/") || (sub && pathname === "/")) {
    const slug = sub ?? (await getCurrentStore()).slug;
    const url = req.nextUrl.clone();
    url.pathname = `/c/${slug}${pathname.startsWith("/cardapio") ? pathname.slice("/cardapio".length) : ""}`;
    return NextResponse.rewrite(url);
  }
  // domínio principal (sem loja no endereço): a página de vendas do Fornum, pública
  if (!sub && pathname === "/") return NextResponse.next();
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
  matcher: ["/", "/:um([a-zA-Z0-9-]{1,40})", "/cardapio", "/cardapio/:path*", "/loja/:path*", "/cozinha", "/cozinha/:path*", "/api/pedidos", "/api/pedidos/:path*", "/api/equipe/:path*", "/api/clientes/importar", "/api/clientes/etiquetas", "/api/clientes/fidelidade", "/api/cardapio", "/api/financeiro/:path*", "/api/configuracoes/:path*", "/api/conversas", "/s/:id", "/api/atendente", "/api/atendente/:path*"],
};
