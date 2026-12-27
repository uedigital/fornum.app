import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getRole } from "@/lib/role-header";
import { ROLE_LABEL } from "@/lib/roles";
import { sair } from "@/app/entrar/actions";

/** Quem está logado, o nível e o botão de sair. Fica dentro de Suspense. */
export async function Account({ dark = false }: { dark?: boolean }) {
  await connection(); // sessão é de cada acesso, nunca do build
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const [{ data }, role] = await Promise.all([supabase.auth.getUser(), getRole()]);
  if (!data.user) return null;
  return (
    <form action={sair} className={`account${dark ? " account--dark" : ""}`}>
      <span className="account-email" title={data.user.email}>
        {data.user.email}
        <small>{ROLE_LABEL[role]}</small>
      </span>
      <button type="submit" className="btn btn--ghost btn--sm">Sair</button>
    </form>
  );
}
