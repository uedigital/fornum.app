/** Baixa um CSV montado no próprio navegador, no formato que o Excel em português abre direto. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  // aspas, e apóstrofo no que a planilha leria como fórmula
  const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(cell).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
