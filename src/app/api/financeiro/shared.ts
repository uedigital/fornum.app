import type { NextRequest } from "next/server";
import { getCurrentStore } from "@/lib/data";
import { H_EMAIL, H_ROLE, isRole } from "@/lib/roles";

/** Financeiro é só do Administrador (o proxy já barra quem não entrou, a Cozinha e o Gerente). */
export async function adminOnly(req: NextRequest) {
  const header = req.headers.get(H_ROLE);
  const role = isRole(header) ? header : "admin";
  if (role !== "admin") return { error: Response.json({ erro: "Só o Administrador mexe no Financeiro." }, { status: 403 }) } as const;
  const store = await getCurrentStore();
  return { store, email: req.headers.get(H_EMAIL) } as const;
}

export const bad = (status: number, erro: string) => Response.json({ erro }, { status });
