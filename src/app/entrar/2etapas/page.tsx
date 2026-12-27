import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { destino } from "@/lib/auth-paths";
import { getCurrentStore } from "@/lib/data";
import { emailProven } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { memberFor } from "@/lib/team";
import { AuthShell } from "../_ui/shell";
import { CodeForm, EnrollForm } from "./forms";

export const metadata: Metadata = { title: "Verificação em 2 etapas" };

async function Step({ searchParams }: { searchParams: PageProps<"/entrar/2etapas">["searchParams"] }) {
  await connection();
  const volta = (await searchParams).volta;
  const v = typeof volta === "string" ? volta : "";
  const supabase = await supabaseServer();
  if (!supabase) redirect("/entrar?erro=indisponivel");
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/entrar");
  const store = await getCurrentStore();
  const member = await memberFor(store.slug, { id: data.user.id, email: data.user.email, emailConfirmed: emailProven(data.user) });
  if (!member) redirect("/entrar/sem-acesso");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect(destino(member.role, v));
  const hasTotp = (data.user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
  if (!hasTotp && member.role !== "admin") redirect(destino(member.role, v));

  return hasTotp ? (
    <AuthShell title="Código do app autenticador" lead="Abra o Google Authenticator (ou outro app autenticador) e digite os 6 números do Fornum.">
      <CodeForm volta={v} />
    </AuthShell>
  ) : (
    <AuthShell step="Proteção do Administrador" title="Ative a verificação em 2 etapas" lead="Quem é Administrador vê preços, recebimento e equipe. Além da senha, vai pedir um código do celular.">
      <EnrollForm volta={v} />
    </AuthShell>
  );
}

export default function DuasEtapasPage({ searchParams }: PageProps<"/entrar/2etapas">) {
  return (
    <Suspense fallback={<main className="login" />}>
      <Step searchParams={searchParams} />
    </Suspense>
  );
}
