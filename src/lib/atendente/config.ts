// Ajustes do atendente. Sem acesso ao banco: usado no servidor e na tela.

export interface Resposta {
  id: string;
  pergunta: string;
  /** vazia: a loja ainda não respondeu, e o atendente não usa */
  resposta: string;
}

export interface Exemplo {
  id: string;
  cliente: string;
  resposta: string;
  mensagemId?: number;
}

export interface AtendenteConfig {
  ligado: boolean;
  quando: "sempre" | "aberta";
  /** depois que alguém da loja responde, o atendente fica quieto na conversa por tantas horas */
  silencioHoras: number;
  tom: "formal" | "descontraido";
  emojis: boolean;
  boasVindas: string;
}

export interface AtendenteSettings extends Partial<AtendenteConfig> {
  respostas?: Resposta[];
  exemplos?: Exemplo[];
}

export const CONFIG_PADRAO: AtendenteConfig = { ligado: false, quando: "sempre", silencioHoras: 2, tom: "descontraido", emojis: true, boasVindas: "" };

export const MAX_RESPOSTAS = 60;
export const MAX_EXEMPLOS = 15;

// perguntas comuns, sem resposta: quem preenche é a loja
const SUGESTOES = [
  "Qual o tamanho da pizza?",
  "Quantas fatias vem?",
  "Dá para pedir meia a meia?",
  "Tem borda recheada?",
  "Quanto tempo demora para chegar?",
  "Vocês entregam no meu bairro?",
  "Aceita vale-refeição?",
  "Tem opção sem glúten ou sem lactose?",
  "Dá para comer aí na loja?",
];

export function atendenteDe(s: AtendenteSettings | undefined) {
  const { respostas, exemplos, ...config } = s ?? {};
  return {
    config: { ...CONFIG_PADRAO, ...config } as AtendenteConfig,
    respostas: respostas ?? SUGESTOES.map((pergunta, i) => ({ id: `s${i + 1}`, pergunta, resposta: "" })),
    exemplos: exemplos ?? [],
  };
}
