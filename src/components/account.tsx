import { connection } from "next/server";
import { AccountMenu } from "@/components/account-menu";
import { supabaseServer } from "@/lib/supabase/server";
import { getRole } from "@/lib/role-header";
import { ROLE_LABEL } from "@/lib/roles";
import { sair } from "@/app/entrar/actions";

/** Quem está logado, o nível e o botão de sair. No painel vira um menu; na cozinha (dark) fica aberto. Fica dentro de Suspense. */
export async function Account({ dark = false }: { dark?: boolean }) {
  await connection(); // sessão é de cada acesso, nunca do build
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const [{ data }, role] = await Promise.all([supabase.auth.getUser(), getRole()]);
  if (!data.user) return null;
  if (!dark) return <AccountMenu email={data.user.email ?? ""} level={ROLE_LABEL[role]} />;
  return (
    <form action={sair} className="account account--dark">
      <span className="account-email" title={data.user.email}>
        {data.user.email}
        <small>{ROLE_LABEL[role]}</small>
      </span>
      <button type="submit" className="btn btn--ghost btn--sm">Sair</button>
    </form>
  );
}
