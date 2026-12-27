import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { sair } from "@/app/entrar/actions";

/** Quem está logado e o botão de sair. Fica dentro de Suspense no topo do painel. */
export async function Account() {
  await connection(); // sessão é de cada acesso, nunca do build
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return (
    <form action={sair} className="account">
      <span className="account-email" title={data.user.email}>{data.user.email}</span>
      <button type="submit" className="btn btn--ghost btn--sm">Sair</button>
    </form>
  );
}
