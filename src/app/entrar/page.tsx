import type { Metadata } from "next";
import { AuthShell } from "./_ui/shell";
import { GoogleButton } from "./_ui/google-button";
import { LoginForm } from "./login-form";
import { VoltaInput } from "./_ui/use-query";

export const metadata: Metadata = { title: "Entrar no painel", robots: { index: false, follow: false } };

export default function EntrarPage() {
  return (
    <AuthShell leadExtra title="Entrar no painel da loja" lead="Pedidos, cozinha, clientes e financeiro. Só entra quem foi convidado pelo Administrador.">
      <GoogleButton campos={<VoltaInput />} depois={<p className="login-or">ou com e-mail e senha</p>} />
      <LoginForm />
    </AuthShell>
  );
}
