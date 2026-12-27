/**
 * Sugestão de categoria pelo NCM (código fiscal de cada produto na NF-e).
 * Ordem de prioridade no sistema real:
 *   1. o mesmo produto do mesmo fornecedor já foi categorizado pela loja → usa o que a loja escolheu;
 *   2. senão, esta tabela pelo começo do NCM;
 *   3. senão, fica sem categoria e a loja escolhe.
 * Fonte dos capítulos: tabela NCM (Mercosul). Prefixos mais longos ganham dos mais curtos.
 */
const RULES: [prefix: string, categoryId: string][] = [
  ["0406", "queijos"], ["0401", "queijos"], ["0402", "queijos"], ["0403", "queijos"], ["0405", "queijos"],
  ["1101", "farinhas"], ["1102", "farinhas"], ["1902", "farinhas"], ["1905", "farinhas"],
  ["0201", "carnes"], ["0202", "carnes"], ["0203", "carnes"], ["0207", "carnes"], ["0210", "carnes"], ["1601", "carnes"], ["1602", "carnes"],
  ["4819", "embalagens"], ["3923", "embalagens"], ["7607", "embalagens"],
  ["07", "hortifruti"], ["08", "hortifruti"],
  ["2201", "bebidas"], ["2202", "bebidas"], ["2203", "bebidas"], ["2204", "bebidas"], ["2009", "bebidas"],
  ["2711", "gas"], ["4401", "gas"], ["4402", "gas"],
  ["2103", "molhos"], ["2002", "molhos"], ["2005", "molhos"], ["1509", "molhos"], ["1517", "molhos"],
  ["3401", "limpeza"], ["3402", "limpeza"], ["4818", "limpeza"], ["3924", "limpeza"],
];

export function suggestCategory(ncm: string): string | null {
  const n = ncm.replace(/\D/g, "");
  let best: [string, string] | null = null;
  for (const r of RULES) if (n.startsWith(r[0]) && (!best || r[0].length > best[0].length)) best = r;
  return best ? best[1] : null;
}
