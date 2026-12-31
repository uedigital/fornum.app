import type { NextRequest } from "next/server";
import { getCurrentStore, getDiningSettings, getMenu } from "@/lib/data";
import { addRound, askBill, cancelTab, closeTab, listTabs, openTab, PAY, serveRound, TabError } from "@/lib/data/tabs";
import { money } from "@/lib/money";
import { getEmail, getRole } from "@/lib/role-header";
import { reqInfo } from "@/lib/session";
import { logAccess, type AccessEntry } from "@/lib/team";

const fail = (status: number, erro: string) => Response.json({ erro }, { status });
const NO_STORE = { headers: { "Cache-Control": "no-store" } };
/** Administrador e Gerente operam as mesas. A Cozinha vê as rodadas como pedidos, na tela dela. */
const allowed = async () => (await getRole()) !== "cozinha";

/** Comandas abertas, para a tela Mesas. */
export async function GET() {
  if (!(await allowed())) return fail(403, "Sem permissão para ver as mesas.");
  const store = await getCurrentStore();
  try {
    return Response.json({ tabs: await listTabs(store.slug) }, NO_STORE);
  } catch (e) {
    if (e instanceof TabError) return fail(503, e.message);
    throw e;
  }
}

export async function POST(req: NextRequest) {
  if (!(await allowed())) return fail(403, "Sem permissão para operar as mesas.");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return fail(400, "Dados inválidos.");
  const store = await getCurrentStore();
  // todo movimento grava quem fez; sem login (só rodando local) fica "teste local"
  const by = (await getEmail()) ?? "teste local";
  const settings = await getDiningSettings(store.slug);
  const tab = typeof b.comanda === "string" && /^\d{1,18}$/.test(b.comanda) ? b.comanda : "";
  const log = async (action: AccessEntry["action"], detail: string) => {
    const info = await reqInfo();
    await logAccess({ storeSlug: store.slug, userId: null, email: by, action, detail, ip: info.ip, userAgent: info.userAgent });
  };
  let aviso: string | undefined;
  try {
    if (b.acao === "abrir") {
      const table = Number(b.mesa);
      const guests = Number(b.pessoas);
      if (!settings.enabled) return fail(409, "O consumo local está desligado nesta loja.");
      if (!Number.isInteger(table) || table < 1 || table > settings.tables) return fail(400, "Mesa inválida.");
      if (!Number.isInteger(guests) || guests < 1 || guests > 30) return fail(400, "De 1 a 30 pessoas.");
      await openTab(store.slug, table, guests, by);
      await log("mesa_aberta", `mesa ${table}, ${guests} ${guests === 1 ? "pessoa" : "pessoas"}`);
      aviso = `Mesa ${table} aberta para ${guests} ${guests === 1 ? "pessoa" : "pessoas"}.`;
    } else if (!tab) {
      return fail(400, "Comanda inválida.");
    } else if (b.acao === "lancar") {
      const lines = b.itens;
      if (!Array.isArray(lines) || !lines.length || lines.length > 40) return fail(400, "A rodada está vazia ou grande demais.");
      if (typeof b.chave !== "string" || !/^[A-Za-z0-9-]{8,40}$/.test(b.chave)) return fail(400, "Envio inválido.");
      const r = await addRound(store.slug, tab, b.chave, lines, await getMenu(store.slug), by);
      aviso = `${r.code} da mesa ${r.table} foi para a cozinha.`;
    } else if (b.acao === "servido") {
      await serveRound(store.slug, tab, String(b.codigo ?? ""), by);
    } else if (b.acao === "pedir_conta") {
      await askBill(store.slug, tab);
    } else if (b.acao === "fechar") {
      const pay = String(b.forma) as keyof typeof PAY;
      if (!Object.hasOwn(PAY, pay)) return fail(400, "Escolha a forma de pagamento.");
      const r = await closeTab(store.slug, tab, pay, b.servico === true, Number(b.total), settings, by);
      await log("comanda_fechada", `mesa ${r.table}, ${money(r.total)}${r.total ? `, ${PAY[pay].label}` : ""}`);
      aviso = `Mesa ${r.table} fechada (${money(r.total)}${r.total ? `, ${PAY[pay].label}` : ""}) e liberada.`;
    } else if (b.acao === "cancelar") {
      const r = await cancelTab(store.slug, tab, Number(b.total), by);
      await log("comanda_cancelada", `mesa ${r.table}, consumo de ${money(r.subtotal)} não cobrado`);
      aviso = `Comanda da mesa ${r.table} cancelada. Nada foi cobrado.`;
    } else {
      return fail(400, "Ação inválida.");
    }
  } catch (e) {
    // a tela recebe junto o estado atual, para mostrar o que mudou em outro aparelho
    if (e instanceof TabError) return Response.json({ erro: e.message, tabs: await listTabs(store.slug).catch(() => undefined) }, { status: 409, ...NO_STORE });
    throw e;
  }
  return Response.json({ tabs: await listTabs(store.slug), aviso }, NO_STORE);
}
