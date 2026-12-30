import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "./_ui/shell";
import { GoogleButton } from "./_ui/google-button";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar no painel", robots: { index: false, follow: false } };

async function Google({ searchParams }: { searchParams: PageProps<"/entrar">["searchParams"] }) {
  const sp = await searchParams;
  const volta = typeof sp.volta === "string" ? sp.volta : undefined;
  const btn = await GoogleButton({ volta });
  return btn ? (
    <>
      {btn}
      <p className="login-or">ou com e-mail e senha</p>
    </>
  ) : null;
}

export default function EntrarPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <AuthShell title="Entrar no painel da loja" lead="Pedidos, cozinha, clientes e financeiro. Só entra quem foi convidado pelo Administrador.">
      <Suspense fallback={null}>
        <Google searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
