"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { publicSub } from "@/lib/data/flags";
import { inviteEmail, sendEmail } from "@/lib/email";
import { storeBase } from "@/lib/store-url";
import { isRole, ROLE_LABEL, type Role } from "@/lib/roles";
import { reqInfo, requireRole } from "@/lib/session";
import { createInvite, logAccess, removeMember, setRole } from "@/lib/team";

export interface InviteResult {
  erro?: string;
  link?: string;
  email?: string;
  /** o convite também saiu por e-mail */
  emailed?: boolean;
  role?: Role;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Só o Administrador (já com a 2ª etapa) convida, muda nível e remove. */
export async function convidar(_prev: InviteResult, form: FormData): Promise<InviteResult> {
  const s = await requireRole("admin");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = form.get("nivel");
  if (!EMAIL.test(email)) return { erro: "Informe um e-mail válido." };
  if (!isRole(role)) return { erro: "Escolha o nível de acesso." };
  const r = await createInvite(s.storeSlug, email, role, s.member.email);
  if ("erro" in r) return { erro: r.erro };
  const info = await reqInfo();
  await logAccess({ storeSlug: s.storeSlug, userId: s.user.id, email: s.member.email, action: "convite_criado", detail: `${email} como ${role}`, ip: info.ip, userAgent: info.userAgent });
  const link = `${storeBase(await publicSub(s.storeSlug), info.origin)}/convite/${r.token}`;
  const store = await getCurrentStore();
  const m = inviteEmail(store.name, ROLE_LABEL[role], link);
  const emailed = await sendEmail(email, m.subject, m.text, m.html);
  revalidatePath("/loja/configuracoes");
  return { link, email, role, emailed };
}

export async function mudarNivel(id: string, role: string): Promise<string | null> {
  const s = await requireRole("admin");
  if (!isRole(role)) return "Nível inválido.";
  const erro = await setRole(s.storeSlug, id, role, s.member);
  revalidatePath("/loja/configuracoes");
  return erro;
}

export async function remover(id: string): Promise<string | null> {
  const s = await requireRole("admin");
  const erro = await removeMember(s.storeSlug, id, s.member);
  revalidatePath("/loja/configuracoes");
  return erro;
}
