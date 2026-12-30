// Leitura da planilha de clientes (exportação do Brendi ou CSV com nome e telefone). Sem banco.

import { customerPhone } from "@/lib/whatsapp/phone";

export type ImportFormat = "brendi" | "generico";
export const FORMAT_LABEL: Record<ImportFormat, string> = { brendi: "Brendi (lista completa)", generico: "CSV genérico (nome e telefone)" };
export const MAX_CSV = 5 * 1024 * 1024;

export interface ImportRow {
  /** DDD + número, igual ao cadastro do Fornum */
  phone: string;
  firstName: string;
  lastName: string;
  orders: number | null;
  /** aaaa-mm-dd */
  lastOrder: string | null;
  segment: string | null;
  products: string | null;
}
export interface InvalidRow { line: number; name: string; phone: string; reason: string }
export interface ParsedCsv { format: ImportFormat; total: number; rows: ImportRow[]; invalid: InvalidRow[]; repeated: number }

/** Separa as linhas e colunas, respeitando aspas. */
function split(text: string, sep: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) out.push([...row, cell]);
  return out;
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const clean = (s: string | undefined) => (s ?? "").replace(/[\u0000-\u001f]+/g, " ").trim();
const optional = (s: string | undefined, max: number) => {
  const v = clean(s).slice(0, max);
  return v && !["—", "-", "n/a"].includes(v.toLowerCase()) ? v : null;
};

/** dd/mm/aaaa em aaaa-mm-dd; data que não existe vira null. */
function isoDate(s: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(s));
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number(m[3]) >= 1990 && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

function whyInvalid(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (!d) return "Sem telefone";
  if (d.startsWith("0800")) return "Número 0800 (telefone mascarado, não é do cliente)";
  if (d.length < 10) return "Faltam dígitos";
  return "Não é um telefone válido do Brasil com DDD";
}

/** Devolve a planilha lida, ou o motivo de não dar para ler. */
export function parseCustomerCsv(bytes: Uint8Array): ParsedCsv | string {
  if (bytes.includes(0)) return "Este arquivo não é um CSV de texto. Exporte a lista como .csv e envie de novo.";
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); // já descarta o BOM
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes); // CSV salvo pelo Excel
  }
  const head = text.slice(0, text.search(/[\r\n]|$/));
  const sep = head.split(";").length >= head.split(",").length ? ";" : ",";
  const [header, ...lines] = split(text, sep);
  if (!header) return "O arquivo está vazio.";
  const cols = header.map(plain);
  const at = (name: string) => cols.indexOf(name);
  const [iName, iPhone, iSeg, iOrders, iLast, iProducts] = ["nome", "telefone", "segmentacao", "pedidos", "ultimo pedido", "produtos mais pedidos"].map(at);
  if (iName < 0 || iPhone < 0) return "Não encontramos as colunas Nome e Telefone na primeira linha. Use a lista completa exportada do Brendi ou um CSV com as colunas nome e telefone.";
  const format: ImportFormat = [iSeg, iOrders, iLast, iProducts].every((i) => i >= 0) ? "brendi" : "generico";

  const byPhone = new Map<string, ImportRow>();
  const invalid: InvalidRow[] = [];
  let total = 0;
  let repeated = 0;
  lines.forEach((l, i) => {
    if (l.every((c) => !c.trim())) return;
    total++;
    const full = optional(l[iName], 120) ?? "";
    const phone = customerPhone(l[iPhone] ?? "");
    if (!phone) return void invalid.push({ line: i + 2, name: full, phone: clean(l[iPhone]).slice(0, 30), reason: whyInvalid(l[iPhone] ?? "") });
    const [first = "", ...rest] = full.split(/\s+/);
    const brendi = format === "brendi";
    const orders = brendi && /^\d{1,6}$/.test(clean(l[iOrders])) ? Number(clean(l[iOrders])) : null;
    const row: ImportRow = {
      phone,
      firstName: first.slice(0, 60),
      lastName: rest.join(" ").slice(0, 60),
      orders,
      lastOrder: brendi ? isoDate(l[iLast]) : null,
      segment: brendi ? optional(l[iSeg], 40) : null,
      products: brendi ? optional(l[iProducts], 500) : null,
    };
    const prev = byPhone.get(phone);
    if (!prev) return void byPhone.set(phone, row);
    // mesmo telefone duas vezes: fica a linha com mais pedidos, completada pela outra
    repeated++;
    const [best, other] = (row.orders ?? 0) > (prev.orders ?? 0) ? [row, prev] : [prev, row];
    const named = best.firstName ? best : other;
    byPhone.set(phone, {
      phone,
      firstName: named.firstName,
      lastName: named.lastName,
      orders: best.orders,
      lastOrder: [best.lastOrder, other.lastOrder].filter(Boolean).sort().pop() ?? null,
      segment: best.segment ?? other.segment,
      products: best.products ?? other.products,
    });
  });
  if (!total) return "O arquivo só tem o cabeçalho, sem nenhum cliente.";
  return { format, total, rows: [...byPhone.values()], invalid, repeated };
}
