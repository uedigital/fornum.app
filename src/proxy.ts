import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { allowedEmail, authRequired, supabaseEnv } from "@/lib/supabase/env";

/**
 * Painel da loja, cozinha e a lista de pedidos só com login.
 * O cardápio, o pagamento e o link do motoboy continuam abertos.
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // o cliente manda o pedido com pagamento na entrega por aqui
  if (pathname === "/api/pedidos" && req.method === "POST") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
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
  if (user && allowedEmail(user.email)) return res;

  if (isApi) return NextResponse.json({ erro: "entre_no_painel" }, { status: 401 });
  const to = req.nextUrl.clone();
  to.pathname = "/entrar";
  to.search = `?volta=${encodeURIComponent(pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/loja/:path*", "/cozinha", "/cozinha/:path*", "/api/pedidos", "/api/pedidos/:path*"],
};
