import type { NextRequest } from "next/server";
import { MAX_CSV, parseCustomerCsv } from "@/lib/customer-csv";
import { getCurrentStore } from "@/lib/data";
import { importCustomers } from "@/lib/data/customer-import";
import { getEmail, getRole } from "@/lib/role-header";
import { fail } from "../../pagamentos/shared";

/**
 * Importar a base de clientes: só o Administrador. Sem "confirmar", devolve a prévia;
 * com ele, grava. A planilha é lida na memória e descartada.
 */
export async function POST(req: NextRequest) {
  if ((await getRole()) !== "admin") return fail(403, "Só o Administrador importa clientes.");
  if (Number(req.headers.get("content-length")) > MAX_CSV + 100_000) return fail(413, "Arquivo grande demais. Envie até 5 MB.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("arquivo");
  if (!(file instanceof File) || !file.size) return fail(400, "Escolha um arquivo .csv.");
  if (!/\.csv$/i.test(file.name)) return fail(400, "Envie um arquivo .csv.");
  if (file.size > MAX_CSV) return fail(413, "Arquivo grande demais. Envie até 5 MB.");
  const parsed = parseCustomerCsv(new Uint8Array(await file.arrayBuffer()));
  if (typeof parsed === "string") return fail(400, parsed);
  try {
    const store = await getCurrentStore();
    const result = await importCustomers(store.slug, parsed, form!.get("quem") === "todos" ? "todos" : "pedidos", form!.get("confirmar") === "1" ? { email: await getEmail() } : undefined);
    return result ? Response.json(result) : fail(503, "Banco de dados não configurado.");
  } catch (e) {
    // só o código do erro: a mensagem do banco pode trazer dados de cliente
    console.error("[importar clientes]", (e as { code?: string }).code ?? "erro");
    return fail(500, "Não foi possível importar agora. Nada foi gravado; tente de novo.");
  }
}
