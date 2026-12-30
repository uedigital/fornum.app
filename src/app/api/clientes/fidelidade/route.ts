import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { adjustBalance, statement } from "@/lib/data/loyalty";
import { getEmail, getRole } from "@/lib/role-header";
import { fail } from "../../pagamentos/shared";

/** Saldo e extrato de cashback de um cliente: Administrador e Gerente. */
export async function GET(req: NextRequest) {
  if ((await getRole()) === "cozinha") return fail(403, "Sem acesso.");
  const store = await getCurrentStore();
  return Response.json(await statement(store.slug, req.nextUrl.searchParams.get("tel") ?? ""), { headers: { "Cache-Control": "no-store" } });
}

/** Ajuste manual do saldo: só o Administrador, com motivo. */
export async function POST(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador ajusta o saldo.");
  const b = (await req.json().catch(() => null)) as { telefone?: unknown; centavos?: unknown; motivo?: unknown } | null;
  const phone = typeof b?.telefone === "string" ? b.telefone.replace(/\D/g, "") : "";
  const cents = b?.centavos;
  const reason = typeof b?.motivo === "string" ? b.motivo.trim().slice(0, 200) : "";
  if (phone.length < 10 || phone.length > 11) return fail(400, "Telefone inválido.");
  if (typeof cents !== "number" || !Number.isInteger(cents) || cents === 0 || Math.abs(cents) > 1_000_00) return fail(400, "O ajuste vai de R$ 0,01 a R$ 1.000,00.");
  if (reason.length < 3) return fail(400, "Escreva o motivo do ajuste.");
  // sem login configurado (só rodando local) não há e-mail
  const problem = await adjustBalance((await getCurrentStore()).slug, phone, cents, reason, (await getEmail()) ?? "Administrador (sem login)");
  return problem ? fail(409, problem) : Response.json({ ok: true });
}
