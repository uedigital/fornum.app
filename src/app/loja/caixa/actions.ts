"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { addCash, CashError, closeSession, currentSession, openSession, viewSession, cancelCash, REASONS, type CashKind, type CashMethod } from "@/lib/data/cash";
import { money, parseCents } from "@/lib/money";
import { getEmail, getRole } from "@/lib/role-header";

export interface CashForm {
  erro?: string;
  ok?: string;
  kind?: CashKind;
}

const MAX = 10_000_000;
const slug = async () => (await getCurrentStore()).slug;
/** Todo movimento grava quem fez. Sem login (só rodando local) fica "teste local". */
const who = async () => (await getEmail()) ?? "teste local";
/** Administrador e Gerente mexem no caixa; a Cozinha não. */
const allowed = async () => (await getRole()) !== "cozinha";
const run = async (fn: () => Promise<CashForm>): Promise<CashForm> => {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof CashError) return { erro: e.message };
    throw e;
  }
};

export async function abrir(_prev: CashForm, form: FormData): Promise<CashForm> {
  if (!(await allowed())) return { erro: "Sem permissão para abrir o caixa." };
  const cents = parseCents(String(form.get("troco") ?? ""));
  if (cents === null || cents < 0 || cents > MAX) return { erro: "Informe o troco que está na gaveta. Se não tem, ponha 0." };
  return run(async () => {
    await openSession(await slug(), cents, await who());
    revalidatePath("/loja/caixa");
    return { ok: "Caixa aberto." };
  });
}

export async function lancar(_prev: CashForm, form: FormData): Promise<CashForm> {
  if (!(await allowed())) return { erro: "Sem permissão para lançar no caixa." };
  const kind = form.get("kind") === "saida" ? "saida" : "entrada";
  const reason = String(form.get("reason") ?? "");
  const method = String(form.get("method") ?? "") as CashMethod;
  const description = String(form.get("description") ?? "").trim().slice(0, 140);
  const cents = parseCents(String(form.get("valor") ?? ""));
  if (!REASONS[kind].includes(reason)) return { erro: "Escolha o motivo.", kind };
  if (!["dinheiro", "pix", "cartao"].includes(method)) return { erro: "Escolha a forma.", kind };
  if (!cents || cents <= 0 || cents > MAX) return { erro: "Informe um valor maior que zero.", kind };
  if (reason.startsWith("Outra") && !description) return { erro: "Descreva o lançamento.", kind };
  return run(async () => {
    await addCash(await slug(), { kind, reason, description, method, amountCents: cents, createdBy: await who() });
    revalidatePath("/loja/caixa");
    return { ok: `${kind === "entrada" ? "Entrada" : "Saída"} lançada.`, kind };
  });
}

/** Fecha com a contagem. Se não bater com o esperado, a justificativa é obrigatória. */
export async function fechar(_prev: CashForm, form: FormData): Promise<CashForm> {
  if (!(await allowed())) return { erro: "Sem permissão para fechar o caixa." };
  const counted = parseCents(String(form.get("contado") ?? ""));
  const expected = Number(form.get("esperado"));
  const note = String(form.get("obs") ?? "").trim().slice(0, 300);
  if (counted === null || counted < 0 || counted > MAX) return { erro: "Conte a gaveta e informe o valor." };
  return run(async () => {
    const store = await slug();
    const open = await currentSession(store);
    if (!open) throw new CashError("O caixa já está fechado.");
    const now = await viewSession(store, open);
    if (counted !== now.drawerCents && !note) {
      return { erro: `A contagem não bate com o esperado (${money(now.drawerCents)}). Explique a diferença para fechar.` };
    }
    const s = await closeSession(store, counted, note, await who());
    const diff = counted - (s.expectedCents ?? 0);
    revalidatePath("/loja/caixa");
    const changed = Number.isFinite(expected) && expected !== s.expectedCents;
    return {
      ok:
        (diff === 0 ? "Caixa fechado. A gaveta bateu." : `Caixa fechado com ${diff > 0 ? "sobra" : "falta"} de ${money(Math.abs(diff))}.`) +
        (changed ? " O esperado mudou enquanto você contava, porque entrou dinheiro de uma entrega." : ""),
    };
  });
}

/** Só o Administrador cancela um lançamento errado, e só com o caixa aberto. Fica registrado. */
export async function apagar(id: string): Promise<{ erro?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador cancela lançamentos." };
  try {
    await cancelCash(await slug(), id, await who());
  } catch (e) {
    if (e instanceof CashError) return { erro: e.message };
    throw e;
  }
  revalidatePath("/loja/caixa");
  return {};
}
