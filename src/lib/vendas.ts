// Página de vendas do Fornum: listas do formulário e oferta. Usado na tela e no servidor.

export const SITE = "https://www.fornum.com.br";
export const VENDAS_SLUG = "fornum-vendas"; // chave de UTM e cookies da página de vendas no navegador
export const SISTEMAS = ["Nenhum", "Brendi", "Anota AI", "Cardápio Web", "Goomer", "Saipos", "iFood só", "Outro"] as const;
export const PEDIDOS_MES = ["Até 300", "301 a 1.000", "1.001 a 3.000", "Mais de 3.000"] as const;
export const PRECO = { cheio: 249, lancamento: 149, vagas: 30 } as const;
export const CONSENT_TEXT = "Aceito que a Ué Digital entre em contato comigo sobre o Fornum por WhatsApp e e-mail.";
/** tempo mínimo entre abrir a página e enviar: abaixo disso é robô */
export const MIN_MS = 3000;
