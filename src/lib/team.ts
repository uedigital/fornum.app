// Equipe da loja, convites e registro de acessos. Só no servidor.

import { createHash, randomBytes } from "node:crypto";
import { ready } from "@/lib/db";
import { isRole, type Role } from "@/lib/roles";

export interface Member {
  id: string;
  storeSlug: string;
  email: string;
  userId: string | null;
  name: string | null;
  role: Role;
  status: "convidado" | "ativo" | "removido";
  inviteExpiresAt: string | null;
  invitedBy: string | null;
  createdAt: string;
  acceptedAt: string | null;
}

interface Row {
  id: string; store_slug: string; email: string; user_id: string | null; name: string | null; role: string;
  status: Member["status"]; invite_expires_at: Date | null; invited_by: string | null; created_at: Date; accepted_at: Date | null;
}
const toMember = (r: Row): Member => ({
  id: r.id, storeSlug: r.store_slug, email: r.email, userId: r.user_id, name: r.name,
  role: isRole(r.role) ? r.role : "cozinha", status: r.status,
  inviteExpiresAt: r.invite_expires_at?.toISOString() ?? null, invitedBy: r.invited_by,
  createdAt: r.created_at.toISOString(), acceptedAt: r.accepted_at?.toISOString() ?? null,
});

const norm = (e: string) => e.trim().toLowerCase();
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Donos definidos na Vercel (FORNUM_DONO): entram como Administrador no primeiro acesso. */
const owners = () => (process.env.FORNUM_DONO ?? "").split(",").map(norm).filter(Boolean);

/**
 * Quem é esse usuário nesta loja. Ativa o convite pendente (ou o dono do
 * FORNUM_DONO) só quando o e-mail da conta está comprovado: entrou pelo Google
 * ou confirmou o e-mail no Supabase. Assim ninguém herda um convite criando
 * conta com o e-mail de outra pessoa.
 */
export async function memberFor(storeSlug: string, user: { id: string; email?: string | null; emailConfirmed?: boolean }): Promise<Member | null> {
  const sql = await ready();
  if (!sql) return null;
  const email = norm(user.email ?? "");
  let [row] = await sql<Row[]>`select * from store_members where store_slug = ${storeSlug} and (user_id = ${user.id} or email = ${email}) order by (user_id = ${user.id}) desc limit 1`;
  if (!row && email && user.emailConfirmed && owners().includes(email)) {
    [row] = await sql<Row[]>`
      insert into store_members (store_slug, email, user_id, role, status, invited_by, accepted_at)
      values (${storeSlug}, ${email}, ${user.id}, 'admin', 'ativo', 'FORNUM_DONO', now())
      on conflict (store_slug, email) do update set updated_at = now()
      returning *`;
  }
  if (!row || row.status === "removido") return null;
  if (row.status === "convidado") {
    if (!user.emailConfirmed || norm(row.email) !== email) return null;
    if (row.invite_expires_at && row.invite_expires_at < new Date()) return null;
    [row] = await sql<Row[]>`
      update store_members set user_id = ${user.id}, status = 'ativo', accepted_at = now(), invite_hash = null, updated_at = now()
      where id = ${row.id} returning *`;
    await logAccess({ storeSlug, userId: user.id, email, action: "convite_aceito", detail: row.role });
  } else if (!row.user_id) {
    [row] = await sql<Row[]>`update store_members set user_id = ${user.id}, updated_at = now() where id = ${row.id} returning *`;
  } else if (row.user_id !== user.id) {
    return null; // outra conta com o mesmo e-mail não herda o acesso
  }
  return toMember(row);
}

export async function listMembers(storeSlug: string): Promise<Member[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<Row[]>`select * from store_members where store_slug = ${storeSlug} and status <> 'removido' order by status, role, email`;
  return rows.map(toMember);
}

const INVITE_DAYS = 7;

/** Cria (ou renova) o convite e devolve o código que vai no link. O banco guarda só o hash. */
export async function createInvite(storeSlug: string, email: string, role: Role, by: string): Promise<{ token: string } | { erro: string }> {
  const sql = await ready();
  if (!sql) return { erro: "Banco de dados não configurado." };
  const e = norm(email);
  const [existing] = await sql<Row[]>`select * from store_members where store_slug = ${storeSlug} and email = ${e}`;
  if (existing?.status === "ativo") return { erro: "Esse e-mail já faz parte da equipe." };
  const token = randomBytes(24).toString("base64url");
  await sql`
    insert into store_members (store_slug, email, role, status, invite_hash, invite_expires_at, invited_by)
    values (${storeSlug}, ${e}, ${role}, 'convidado', ${hash(token)}, now() + ${`${INVITE_DAYS} days`}::interval, ${by})
    on conflict (store_slug, email) do update set
      role = excluded.role, status = 'convidado', user_id = null, invite_hash = excluded.invite_hash,
      invite_expires_at = excluded.invite_expires_at, invited_by = excluded.invited_by, accepted_at = null, updated_at = now()`;
  return { token };
}

/** Convite válido pelo código do link (não aceito, não vencido). */
export async function findInvite(token: string): Promise<Member | null> {
  const sql = await ready();
  if (!sql || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await sql<Row[]>`select * from store_members where invite_hash = ${hash(token)} and status = 'convidado' and invite_expires_at > now()`;
  return row ? toMember(row) : null;
}

/** Liga a conta ao convite. Exige que o e-mail da conta seja o do convite. */
export async function acceptInvite(token: string, user: { id: string; email?: string | null }, name?: string): Promise<Member | { erro: string }> {
  const sql = await ready();
  const inv = await findInvite(token);
  if (!sql || !inv) return { erro: "Este convite venceu ou já foi usado. Peça um novo ao administrador." };
  if (norm(user.email ?? "") !== inv.email) return { erro: `Este convite é para ${inv.email}. Entre com esse e-mail.` };
  const [row] = await sql<Row[]>`
    update store_members set user_id = ${user.id}, status = 'ativo', accepted_at = now(), invite_hash = null,
      name = coalesce(${name ?? null}, name), updated_at = now()
    where id = ${inv.id} returning *`;
  await logAccess({ storeSlug: inv.storeSlug, userId: user.id, email: inv.email, action: "convite_aceito", detail: inv.role });
  return toMember(row);
}

export async function setRole(storeSlug: string, id: string, role: Role, by: Member): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "Banco de dados não configurado.";
  const [m] = await sql<Row[]>`select * from store_members where store_slug = ${storeSlug} and id = ${id}`;
  if (!m) return "Pessoa não encontrada.";
  if (m.id === by.id) return "Você não pode mudar o seu próprio nível.";
  if (m.role === "admin" && role !== "admin" && (await adminCount(storeSlug)) <= 1) return "A loja precisa de pelo menos um Administrador.";
  await sql`update store_members set role = ${role}, updated_at = now() where id = ${id}`;
  await logAccess({ storeSlug, userId: by.userId, email: by.email, action: "nivel_alterado", detail: `${m.email}: ${m.role} para ${role}` });
  return null;
}

export async function removeMember(storeSlug: string, id: string, by: Member): Promise<string | null> {
  const sql = await ready();
  if (!sql) return "Banco de dados não configurado.";
  const [m] = await sql<Row[]>`select * from store_members where store_slug = ${storeSlug} and id = ${id}`;
  if (!m) return "Pessoa não encontrada.";
  if (m.id === by.id) return "Você não pode remover a si mesmo.";
  if (m.role === "admin" && m.status === "ativo" && (await adminCount(storeSlug)) <= 1) return "A loja precisa de pelo menos um Administrador.";
  await sql`update store_members set status = 'removido', invite_hash = null, updated_at = now() where id = ${id}`;
  await logAccess({ storeSlug, userId: by.userId, email: by.email, action: m.status === "convidado" ? "convite_cancelado" : "acesso_removido", detail: m.email });
  return null;
}

async function adminCount(storeSlug: string) {
  const sql = await ready();
  if (!sql) return 0;
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from store_members where store_slug = ${storeSlug} and role = 'admin' and status = 'ativo'`;
  return r.n;
}

// ---------- registro de acessos ----------

export type AccessAction =
  | "login" | "login_google" | "login_falhou" | "login_bloqueado" | "sem_acesso" | "saiu"
  | "2etapas_ativada" | "2etapas_ok" | "2etapas_falhou"
  | "senha_esqueci" | "senha_trocada"
  | "convite_criado" | "convite_aceito" | "convite_cancelado" | "nivel_alterado" | "acesso_removido" | "modo_alterado" | "mesa_aberta" | "comanda_fechada" | "comanda_cancelada" | "fidelizacao_alterada";

export interface AccessEntry {
  storeSlug: string;
  userId?: string | null;
  email?: string | null;
  action: AccessAction;
  detail?: string;
  ip?: string | null;
  userAgent?: string | null;
}

export async function logAccess(e: AccessEntry) {
  const sql = await ready();
  if (!sql) return;
  try {
    await sql`
      insert into access_log (store_slug, user_id, email, action, detail, ip, user_agent)
      values (${e.storeSlug}, ${e.userId ?? null}, ${e.email ? norm(e.email) : null}, ${e.action}, ${e.detail ?? null},
              ${e.ip ?? null}, ${e.userAgent?.slice(0, 200) ?? null})`;
  } catch (err) {
    console.error("[access_log]", err); // o registro nunca derruba o login
  }
}

export interface AccessRow { at: string; email: string | null; action: AccessAction; detail: string | null; ip: string | null; userAgent: string | null }

export async function recentAccess(storeSlug: string, limit = 100): Promise<AccessRow[]> {
  const sql = await ready();
  if (!sql) return [];
  const rows = await sql<{ created_at: Date; email: string | null; action: AccessAction; detail: string | null; ip: string | null; user_agent: string | null }[]>`
    select created_at, email, action, detail, ip, user_agent from access_log where store_slug = ${storeSlug} order by created_at desc limit ${limit}`;
  return rows.map((r) => ({ at: r.created_at.toISOString(), email: r.email, action: r.action, detail: r.detail, ip: r.ip, userAgent: r.user_agent }));
}

/**
 * Bloqueio contra força bruta: 5 senhas erradas para o mesmo e-mail
 * ou 20 do mesmo IP em 15 minutos travam novas tentativas por 15 minutos.
 */
export async function loginBlocked(email: string, ip: string | null): Promise<boolean> {
  const sql = await ready();
  if (!sql) return false;
  const [r] = await sql<{ by_email: number; by_ip: number }[]>`
    select
      count(*) filter (where email = ${norm(email)})::int as by_email,
      count(*) filter (where ip = ${ip ?? "-"})::int as by_ip
    from access_log
    where action = 'login_falhou' and created_at > now() - interval '15 minutes'`;
  return r.by_email >= 5 || r.by_ip >= 20;
}
