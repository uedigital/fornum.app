"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { addCash, removeCash, REASONS, type CashKind, type CashMethod } from "@/lib/data/cash";
import { parseCents } from "@/lib/money";
import { getEmail, getRole } from "@/lib/role-header";

export interface CashForm {
  erro?: string;
  ok?: string;
  kind?: CashKind;
}

/** Lança uma entrada ou saída. Administrador e Gerente. */
export async function lancar(_prev: CashForm, form: FormData): Promise<CashForm> {
  const role = await getRole();
  if (role === "cozinha") return { erro: "Sem permissão para lançar no caixa." };
  const kind = form.get("kind") === "saida" ? "saida" : "entrada";
  const reason = String(form.get("reason") ?? "");
  const method = String(form.get("method") ?? "") as CashMethod;
  const description = String(form.get("description") ?? "").trim().slice(0, 140);
  const cents = parseCents(String(form.get("valor") ?? ""));
  if (!REASONS[kind].includes(reason)) return { erro: "Escolha o motivo.", kind };
  if (!["dinheiro", "pix", "cartao"].includes(method)) return { erro: "Escolha a forma.", kind };
  if (!cents || cents <= 0 || cents > 10_000_000) return { erro: "Informe um valor maior que zero.", kind };
  if (reason.startsWith("Outra") && !description) return { erro: "Descreva o lançamento.", kind };
  const store = await getCurrentStore();
  await addCash(store.slug, { kind, reason, description, method, amountCents: cents, createdBy: await getEmail() });
  revalidatePath("/loja/caixa");
  return { ok: `${kind === "entrada" ? "Entrada" : "Saída"} lançada.`, kind };
}

/** Só o Administrador apaga um lançamento errado. */
export async function apagar(id: string): Promise<{ erro?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador apaga lançamentos." };
  await removeCash((await getCurrentStore()).slug, id);
  revalidatePath("/loja/caixa");
  return {};
}
