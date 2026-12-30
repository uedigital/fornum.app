// Porta de entrada do atendente para quem liga o WhatsApp. Ver docs/atendente.md.

import { getFlags } from "@/lib/data/flags";
import { atendenteDe } from "./config";
import { pausar } from "./dados";

export { passarParaPessoa, responderMensagem, temChave, type Entrada, type Saida } from "./motor";
export { estaPausada, historicoDaConversa, marcarHandoff, resolverPorNumero, temConversa, type Mensagem } from "./dados";

/** Chame quando alguém da loja responder numa conversa (pelo Fornum ou pelo celular). */
export async function pausarPorRespostaHumana(storeSlug: string, waId: string, texto?: string) {
  const { config } = atendenteDe((await getFlags(storeSlug)).atendente);
  await pausar(storeSlug, waId, config.silencioHoras, texto);
}
