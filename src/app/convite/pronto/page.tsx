import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { homeOf, ROLE_HELP, ROLE_LABEL } from "@/lib/roles";
import { currentSession } from "@/lib/session";
import { AuthShell } from "@/app/entrar/_ui/shell";

export const metadata: Metadata = { title: "Tudo certo", robots: { index: false } };

async function Done() {
  await connection();
  const s = await currentSession();
  if (!s) {
    return (
      <AuthShell title="Conta criada" lead="Entre com o seu e-mail para começar.">
        <Link href="/entrar" className="btn btn--primary">Entrar</Link>
      </AuthShell>
    );
  }
  const meta = s.user.user_metadata as { name?: string; full_name?: string } | undefined;
  const first = (meta?.name ?? meta?.full_name ?? s.member.name ?? "").trim().split(" ")[0];
  return (
    <AuthShell step="Pronto" title={first ? `Tudo certo, ${first}` : "Tudo certo"} lead="Sua conta está ativa nesta loja.">
      <div className="role-card">
        <strong>Nível: {ROLE_LABEL[s.member.role]}</strong>
        <span className="muted">{ROLE_HELP[s.member.role]}</span>
      </div>
      <Link href={homeOf(s.member.role)} className="btn btn--primary" style={{ minHeight: 44, justifyContent: "center" }}>
        {s.member.role === "cozinha" ? "Abrir a cozinha" : "Abrir o painel"}
      </Link>
    </AuthShell>
  );
}

export default function ProntoPage() {
  return (
    <Suspense fallback={<main className="login" />}>
      <Done />
    </Suspense>
  );
}
