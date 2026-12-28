"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/data";
import { addCourier, removeCourier, rotateToken, type StoreCourier } from "@/lib/data/couriers";
import { setFlags } from "@/lib/data/flags";
import { settleCourier } from "@/lib/data/settle";
import { getEmail, getRole } from "@/lib/role-header";

const who = async () => (await getEmail()) ?? "teste local";

/** Administrador e Gerente cadastram motoboy. */
export async function cadastrarMotoboy(name: string, phone: string): Promise<{ erro?: string; courier?: StoreCourier }> {
  if ((await getRole()) === "cozinha") return { erro: "Sem permissão." };
  const n = name.trim().slice(0, 60);
  const p = phone.replace(/\D/g, "");
  if (n.length < 2) return { erro: "Informe o nome." };
  if (p.length < 10 || p.length > 11) return { erro: "Informe o WhatsApp com DDD." };
  const pretty = p.length === 11 ? `(${p.slice(0, 2)}) ${p.slice(2, 7)}-${p.slice(7)}` : `(${p.slice(0, 2)}) ${p.slice(2, 6)}-${p.slice(6)}`;
  const courier = await addCourier((await getCurrentStore()).slug, n, pretty, await who());
  revalidatePath("/loja/motoboys");
  return { courier };
}

/** Troca o link: o anterior para de abrir na hora. */
export async function trocarLink(id: string): Promise<{ erro?: string; courier?: StoreCourier }> {
  if ((await getRole()) === "cozinha") return { erro: "Sem permissão." };
  const courier = await rotateToken((await getCurrentStore()).slug, id);
  if (!courier) return { erro: "Motoboy não encontrado." };
  revalidatePath("/loja/motoboys");
  return { courier };
}

/** Só o Administrador remove motoboy. */
export async function removerMotoboy(id: string): Promise<{ erro?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador remove motoboy." };
  const erro = await removeCourier((await getCurrentStore()).slug, id, await who());
  if (erro) return { erro };
  revalidatePath("/loja/motoboys");
  return {};
}

/** Diária e mínimo garantido: só o Administrador define valores. */
export async function salvarRegra(dailyCents: number, minimumCents: number): Promise<{ erro?: string }> {
  if ((await getRole()) !== "admin") return { erro: "Só o Administrador muda a diária e o mínimo." };
  const ok = (v: number) => Number.isInteger(v) && v >= 0 && v <= 1_000_000;
  if (!ok(dailyCents) || !ok(minimumCents)) return { erro: "Valores inválidos." };
  await setFlags((await getCurrentStore()).slug, { courierRule: { dailyCents, minimumCents } });
  revalidatePath("/loja/motoboys");
  return {};
}

/** Acerta com o motoboy: grava o acerto e lança o pagamento como saída do caixa aberto. */
export async function acertar(courierId: string): Promise<{ erro?: string; ok?: string }> {
  if ((await getRole()) === "cozinha") return { erro: "Sem permissão." };
  const r = await settleCourier((await getCurrentStore()).slug, courierId, await who());
  if (r.erro || !r.settlement) return { erro: r.erro ?? "Não foi possível acertar." };
  revalidatePath("/loja/motoboys");
  revalidatePath("/loja/caixa");
  const s = r.settlement;
  return { ok: `Acerto de ${s.courierName} feito. Saída de ${(s.dueCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} lançada no caixa.` };
}
