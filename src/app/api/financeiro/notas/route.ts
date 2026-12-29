import type { NextRequest } from "next/server";
import { deleteInvoice, draftFromNfe, expenseCategories, FinanceError, savePhotoInvoice, saveXmlInvoice, setCategory, type BaseUnit } from "@/lib/data/finance";
import { NfeError, parseNfe } from "@/lib/nfe";
import { adminOnly, bad } from "../shared";

type Body =
  | { acao: "ler"; xml: string }
  | { acao: "salvar"; xml: string; escolhas: { line: number; categoryId: string; contentQty: number; baseUnit: BaseUnit }[] }
  | { acao: "foto"; fornecedor: string; totalCents: number; categoryId: string; data: string }
  | { acao: "categoria"; itemId?: string; invoiceId?: string; categoryId: string }
  | { acao: "apagar"; id: string };

const CATS = () => new Set(expenseCategories().map((c) => c.id));
const BASES = new Set(["g", "ml", "un"]);

export async function POST(req: NextRequest) {
  const who = await adminOnly(req);
  if ("error" in who) return who.error;
  const slug = who.store.slug;
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b) return bad(400, "Pedido inválido.");
  try {
    if (b.acao === "ler") {
      const nfe = parseNfe(String(b.xml ?? ""));
      return Response.json({ nota: { ...nfe, items: undefined }, itens: await draftFromNfe(slug, nfe) });
    }
    if (b.acao === "salvar") {
      const nfe = parseNfe(String(b.xml ?? ""));
      const draft = await draftFromNfe(slug, nfe);
      const cats = CATS();
      const items = draft.map((d) => {
        const c = b.escolhas?.find((e) => e.line === d.line);
        const categoryId = c?.categoryId && cats.has(c.categoryId) ? c.categoryId : d.categoryId;
        if (!categoryId) throw new FinanceError(`Escolha a categoria de ${d.description}.`);
        const contentQty = c && Number.isFinite(c.contentQty) && c.contentQty > 0 ? c.contentQty : d.contentQty;
        const baseUnit = c && BASES.has(c.baseUnit) ? c.baseUnit : d.baseUnit;
        return { ...d, categoryId, categorySource: c && c.categoryId !== d.categoryId ? ("loja" as const) : d.categorySource, contentQty, baseUnit };
      });
      const id = await saveXmlInvoice(slug, nfe, items, who.email);
      return Response.json({ ok: true, id, mes: monthOf(nfe.issuedAt) });
    }
    if (b.acao === "foto") {
      const total = Math.round(Number(b.totalCents));
      if (!String(b.fornecedor ?? "").trim() || !(total > 0) || !CATS().has(b.categoryId)) return bad(400, "Informe o fornecedor, o valor e a categoria.");
      await savePhotoInvoice(slug, { supplier: String(b.fornecedor).trim().slice(0, 120), totalCents: total, categoryId: b.categoryId, date: String(b.data ?? "") }, who.email);
      return Response.json({ ok: true, mes: /^\d{4}-\d{2}/.test(String(b.data)) ? String(b.data).slice(0, 7) : monthOf("") });
    }
    if (b.acao === "categoria") {
      if (!CATS().has(b.categoryId)) return bad(400, "Categoria inválida.");
      await setCategory(slug, { itemId: b.itemId, invoiceId: b.invoiceId }, b.categoryId);
      return Response.json({ ok: true });
    }
    if (b.acao === "apagar") {
      await deleteInvoice(slug, String(b.id));
      return Response.json({ ok: true });
    }
    return bad(400, "Ação inválida.");
  } catch (e) {
    if (e instanceof NfeError || e instanceof FinanceError) return bad(400, e.message);
    console.error("[financeiro/notas]", e);
    return bad(500, "Não deu para salvar agora. Tente de novo.");
  }
}

/** Mês (AAAA-MM, horário de Brasília) em que a nota entra: o da data de emissão. */
function monthOf(iso: string) {
  const d = iso ? new Date(iso) : new Date();
  const t = new Date((Number.isNaN(d.getTime()) ? Date.now() : d.getTime()) - 3 * 3600_000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}
