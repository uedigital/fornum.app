import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { ROLE_HELP, ROLE_LABEL } from "@/lib/roles";
import { findInvite } from "@/lib/team";
import { AuthShell } from "@/app/entrar/_ui/shell";
import { GoogleButton } from "@/app/entrar/_ui/google-button";
import { InviteWizard } from "./wizard";

export const metadata: Metadata = { title: "Convite para a equipe", robots: { index: false } };

async function Invite({ params, searchParams }: PageProps<"/convite/[token]">) {
  await connection();
  const { token } = await params;
  const erro = (await searchParams).erro;
  const [inv, store] = await Promise.all([findInvite(token), getCurrentStore()]);
  if (!inv) {
    return (
      <AuthShell title="Este convite não vale mais" lead="Ele venceu (vale 7 dias), já foi usado ou foi cancelado. Peça um novo ao Administrador da loja.">
        <Link href="/entrar" className="btn btn--ghost">Já tenho conta: entrar</Link>
      </AuthShell>
    );
  }
  return (
    <InviteWizard
      token={token}
      email={inv.email}
      role={inv.role}
      roleLabel={ROLE_LABEL[inv.role]}
      roleHelp={ROLE_HELP[inv.role]}
      storeName={store.name}
      erro={typeof erro === "string" ? (erro === "google" ? "Não foi possível entrar com o Google. Tente de novo." : erro) : undefined}
      google={await GoogleButton({ convite: token, label: `Continuar com Google (${inv.email})` })}
    />
  );
}

export default function ConvitePage(props: PageProps<"/convite/[token]">) {
  return (
    <Suspense fallback={<main className="login" />}>
      <Invite {...props} />
    </Suspense>
  );
}
