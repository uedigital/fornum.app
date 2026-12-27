import type { Metadata } from "next";
import { sair } from "../actions";
import { AuthShell } from "../_ui/shell";

export const metadata: Metadata = { title: "Sem acesso" };

export default function SemAcessoPage() {
  return (
    <AuthShell title="Esta conta não tem acesso" lead="Ela não faz parte da equipe desta loja, ou o acesso foi removido. Peça um convite ao Administrador.">
      <form action={sair}>
        <button type="submit" className="btn btn--primary" style={{ width: "100%" }}>Entrar com outra conta</button>
      </form>
    </AuthShell>
  );
}
