// Página de vendas do Fornum: listas do formulário e oferta. Usado na tela e no servidor.

export const SITE = "https://www.fornum.com.br";
export const VENDAS_SLUG = "fornum-vendas"; // chave de UTM e cookies da página de vendas no navegador
export const SISTEMAS = ["Nenhum", "Brendi", "Anota AI", "Cardápio Web", "Goomer", "Saipos", "iFood só", "Outro"] as const;
export const PEDIDOS_MES = ["Até 300", "301 a 1.000", "1.001 a 3.000", "Mais de 3.000"] as const;
/** Preços por mês, em reais. `lancamento` é garantido por `GARANTIA` para os primeiros `VAGAS` clientes. */
export const PLANOS = {
  essencial: { nome: "Essencial", cheio: 249, lancamento: 149 },
  ia: { nome: "Com atendente IA", cheio: 349, lancamento: 199 },
} as const;
export const VAGAS = 30;
export const GARANTIA = "6 meses";
/** conversas por mês incluídas no atendente IA */
export const CONVERSAS_IA = "1.500";
/** custo cobrado pela Meta, fora da mensalidade (valor informado em janeiro de 2027) */
export const CUSTO_META = "As mensagens do WhatsApp oficial acima da franquia gratuita da Meta (1.000 por mês por número) são cobradas pela Meta direto na conta do restaurante, hoje R$ 0,035 por mensagem.";
/** implantação do cardápio, em reais: grátis para os primeiros `VAGAS` */
export const IMPLANTACAO = 500;
export const PLANOS_INTERESSE = [PLANOS.essencial.nome, PLANOS.ia.nome, "Ainda não sei"] as const;
export const CONSENT_TEXT = "Aceito que a Ué Digital entre em contato comigo sobre o Fornum por WhatsApp e e-mail.";
/** tempo mínimo entre abrir a página e enviar: abaixo disso é robô */
export const MIN_MS = 3000;
