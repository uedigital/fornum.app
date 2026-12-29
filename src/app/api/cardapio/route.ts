import { setFlags } from "@/lib/data/flags";
import type { NextRequest } from "next/server";
import { getStoreBySlug } from "@/lib/data";
import { invalidMenu, loadMenu, menuVersion, onlyAvailability, saveMenu } from "@/lib/data/menu";
import type { MenuDoc } from "@/lib/menu-price";
import { can, H_EMAIL, H_ROLE, isRole } from "@/lib/roles";
import { fail } from "../pagamentos/shared";
import { MAX_UPLOAD, PhotoError, savePhoto } from "@/lib/data/photos";

/**
 * O painel grava o cardápio inteiro. Administrador muda tudo; Gerente só
 * esgota ou volta itens (o resto do que ele mandar é ignorado). O proxy
 * barra quem não entrou e a Cozinha.
 */
export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { loja?: string; cardapio?: MenuDoc; versao?: string } | null;
  const store = await getStoreBySlug(b?.loja ?? "");
  if (!store) return fail(404, "Loja não encontrada.");
  const problem = invalidMenu(b?.cardapio);
  if (problem) return fail(400, problem);
  const header = req.headers.get(H_ROLE);
  // sem login configurado (só local) vale como Administrador
  const role = isRole(header) ? header : "admin";
  if (!can.toggleAvailability(role)) return fail(403, "Sem permissão para mudar o cardápio.");
  const full = can.editPrices(role);
  // o painel aberto há tempo não grava por cima do que outra tela (ou um ajuste) salvou depois.
  // O Gerente só mexe em disponibilidade, que já é juntada ao cardápio atual, então não precisa conferir.
  if (full && typeof b?.versao === "string" && b.versao !== (await menuVersion(store.slug)))
    return Response.json({ erro: "O cardápio foi alterado em outra tela depois que você abriu esta. Recarregue a página para ver a versão atual e refaça a mudança.", conflito: true }, { status: 409 });
  const next = full ? b!.cardapio! : onlyAvailability(await loadMenu(store.slug), b!.cardapio!);
  const versao = await saveMenu(store.slug, next, req.headers.get(H_EMAIL));
  return Response.json({ ok: true, cardapio: next, versao });
}

/** Foto de produto: só o Administrador envia. Devolve o endereço para gravar no produto. */
export async function POST(req: NextRequest) {
  const header = req.headers.get(H_ROLE);
  const role = isRole(header) ? header : "admin";
  if (!can.editPrices(role)) return fail(403, "Só o Administrador troca as fotos.");
  const form = await req.formData().catch(() => null);
  const store = await getStoreBySlug(String(form?.get("loja") ?? ""));
  if (!store) return fail(404, "Loja não encontrada.");
  const file = form?.get("foto");
  const formato = form?.get("formato");
  if ((formato === "capa" || formato === "logo") && form?.get("remover") === "1") {
    await setFlags(store.slug, formato === "capa" ? { coverUrl: null } : { logoUrl: null });
    return Response.json({ url: null });
  }
  if (!(file instanceof File) || file.size === 0) return fail(400, "Escolha uma foto.");
  if (file.size > MAX_UPLOAD) return fail(413, "Foto grande demais. Envie até 4 MB.");
  try {
    const capa = formato === "capa";
    const url = await savePhoto(store.slug, Buffer.from(await file.arrayBuffer()), capa ? "capa" : "quadrada");
    if (capa) await setFlags(store.slug, { coverUrl: url });
    if (formato === "logo") await setFlags(store.slug, { logoUrl: url });
    return Response.json({ url });
  } catch (e) {
    return fail(400, e instanceof PhotoError ? e.message : "Não deu para salvar a foto.");
  }
}
