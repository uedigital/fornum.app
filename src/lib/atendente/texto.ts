// Funções de texto do atendente (sem banco).

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const SEM_CARTAO = "[número de cartão removido]";

/** Número de cartão (13 a 19 dígitos que passam no Luhn) não vai para o modelo nem para o banco. */
export function tirarCartao(texto: string): { texto: string; tinha: boolean } {
  let tinha = false;
  const limpo = texto.replace(/\d(?:[ .-]?\d){12,18}/g, (m) => {
    const d = m.replace(/\D/g, "");
    let soma = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
      soma += n;
    }
    if (soma % 10) return m;
    tinha = true;
    return SEM_CARTAO;
  });
  // o webhook já apaga o número antes de gravar: a marca também conta como "veio cartão"
  return { texto: limpo, tinha: tinha || limpo.includes(SEM_CARTAO) };
}

/** Aplica as regras de escrita na resposta do modelo e separa em mensagens curtas. */
export function emMensagens(texto: string, emojis: boolean): string[] {
  let t = texto
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/[—–]/g, "-")
    // o WhatsApp usa um asterisco só para negrito
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/^#+\s*/gm, "");
  if (!emojis) t = t.replace(/[ \t]*(\p{Extended_Pictographic}|\u200d|\ufe0f)+/gu, "");
  const partes = t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return partes.length > 5 ? [...partes.slice(0, 4), partes.slice(4).join("\n")] : partes;
}

/** DDD + 8 últimos dígitos de um celular ou fixo do Brasil (o WhatsApp às vezes manda sem o nono dígito). */
export function chaveTelefone(waId: string): { ddd: string; fim: string } | null {
  const m = /^55(\d{2})9?(\d{8})$/.exec(waId);
  return m ? { ddd: m[1], fim: m[2] } : null;
}
