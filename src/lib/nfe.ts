// Leitura do XML da NF-e (ou NFC-e) de compra. Só no servidor.
// Pega o que o Financeiro usa: chave, número, data, fornecedor, total e cada item (código, descrição, NCM, quantidade, unidade, valores).

import { XMLParser } from "fast-xml-parser";

export interface NfeItem {
  line: number;
  code: string;
  description: string;
  ncm: string;
  qty: number;
  unit: string;
  /** valor unitário em centavos (pode ter fração) */
  unitCents: number;
  /** valor do item já com desconto, em centavos */
  totalCents: number;
}

export interface Nfe {
  accessKey: string;
  number: string;
  issuedAt: string;
  supplier: string;
  cnpj: string;
  totalCents: number;
  items: NfeItem[];
}

export class NfeError extends Error {}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const cents = (v: unknown) => Math.round(num(v) * 100);
const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export function parseNfe(xml: string): Nfe {
  if (xml.length > 3_000_000) throw new NfeError("Arquivo grande demais para uma nota.");
  let doc: Record<string, unknown>;
  try {
    doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true, parseTagValue: false, processEntities: false }).parse(xml);
  } catch {
    throw new NfeError("Não consegui ler esse XML.");
  }
  const root = (doc.nfeProc as Record<string, unknown> | undefined)?.NFe ?? doc.NFe;
  const inf = (root as Record<string, unknown> | undefined)?.infNFe as Record<string, any> | undefined;
  if (!inf) throw new NfeError("Esse XML não é de uma NF-e. Use o XML que o fornecedor envia por e-mail (ou baixe no portal da nota).");
  const key = String(inf["@Id"] ?? "").replace(/^NFe/, "");
  const ide = inf.ide ?? {};
  const emit = inf.emit ?? {};
  const items: NfeItem[] = arr(inf.det).map((d: any, i: number) => {
    const p = d.prod ?? {};
    const gross = cents(p.vProd);
    const off = cents(p.vDesc);
    return {
      line: Number(d["@nItem"] ?? i + 1),
      code: String(p.cProd ?? "").trim(),
      description: String(p.xProd ?? "").trim(),
      ncm: String(p.NCM ?? "").replace(/\D/g, ""),
      qty: num(p.qCom) || 1,
      unit: String(p.uCom ?? "UN").trim().toUpperCase(),
      unitCents: num(p.vUnCom) * 100,
      totalCents: Math.max(0, gross - off),
    };
  });
  if (!items.length) throw new NfeError("A nota não tem itens.");
  const total = cents(inf.total?.ICMSTot?.vNF) || items.reduce((t, x) => t + x.totalCents, 0);
  return {
    accessKey: /^\d{44}$/.test(key) ? key : "",
    number: String(ide.nNF ?? ""),
    issuedAt: String(ide.dhEmi ?? ide.dEmi ?? ""),
    supplier: String(emit.xFant || emit.xNome || "Fornecedor").trim(),
    cnpj: String(emit.CNPJ ?? emit.CPF ?? "").replace(/\D/g, ""),
    totalCents: total,
    items,
  };
}

/**
 * Quanto vem em cada unidade comprada, na unidade base (g, ml ou un), para achar o custo por grama.
 * KG = 1000 g, L = 1000 ml. Para CX, FD, PCT, UN, lê o peso ou volume e a quantidade da descrição
 * ("Farinha 25kg" = 25000 g; "Guaraná 2L fardo 6" = 12000 ml; "Caixa pizza pct 50" = 50 un).
 */
export function guessContent(unit: string, description: string): { qty: number; base: "g" | "ml" | "un" } {
  const u = unit.toUpperCase();
  if (u === "KG" || u === "KGS") return { qty: 1000, base: "g" };
  if (u === "G" || u === "GR") return { qty: 1, base: "g" };
  if (u === "L" || u === "LT" || u === "LTS") return { qty: 1000, base: "ml" };
  if (u === "ML") return { qty: 1, base: "ml" };
  const d = description.toLowerCase().replace(",", ".");
  const size = d.match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|l|lt|ml)\b/);
  const pack = d.match(/(?:fardo|fd|cx|caixa|pct|pacote|c\/|com|x)\s*(\d{1,4})\b(?!\s*(?:kg|g|gr|l|lt|ml|cm)\b)/) ?? d.match(/\b(\d{1,4})\s*(?:un|und|unid|unidades)\b/);
  const n = pack ? Number(pack[1]) : 1;
  if (size) {
    const v = Number(size[1]);
    const unitOf = size[2];
    if (unitOf === "kg") return { qty: v * 1000 * n, base: "g" };
    if (unitOf === "g" || unitOf === "gr") return { qty: v * n, base: "g" };
    if (unitOf === "l" || unitOf === "lt") return { qty: v * 1000 * n, base: "ml" };
    return { qty: v * n, base: "ml" };
  }
  return { qty: n, base: "un" };
}
