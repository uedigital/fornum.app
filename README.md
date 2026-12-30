# Fornum

Sistema de pedidos, entrega e cardápio para pizzarias. Primeiro cliente: Hugo’s Pizza (Novo Hamburgo/RS).

Esta etapa é o **front-end navegável**: todas as telas funcionam no navegador com dados de exemplo. Ainda não tem banco, login, Mercado Pago nem Google Maps de verdade.

## Rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000. A página inicial é a de vendas do Fornum; a lista de todas as telas e dos estados de erro e vazio fica em `/loja/telas`.

## Telas

**Loja (computador)**, em `/loja`:

- `pedidos`: kanban do turno com o WhatsApp da loja ao lado, aceite automático, coluna Em análise recolhível e o botão **Simular turno**, que faz pedidos chegarem e a cozinha andar sozinha.
- `entrega`: faixas de 1 km pela rota loja → cliente, com taxa do cliente, repasse do motoboy e saldo da loja; testador de endereço.
- `motoboys`: fechamento do turno (maior entre diária + repasses e o mínimo garantido) e acerto do dinheiro recebido.
- `cardapio`: categorias (arrastar para reordenar), produtos, preço promocional, disponível/em falta, meia a meia e complementos.
- `clientes`: busca e filtros por situação (recorrente, primeiro pedido, sumido, novo contato).
- `financeiro`: resultado do mês, compras por categoria e lançamento de nota fiscal (XML ou foto).

**Cliente (celular)**, em `/c/hugos-pizza`: cardápio, sacola, endereço com taxa pela rota, pagamento (maquininha ou dinheiro na entrega; com o Mercado Pago configurado, também Pix e crédito), Pix com prazo de 30 min e pedido confirmado.

**Estados para testar** (parâmetro `?estado=`): `vazio` em pedidos, motoboys e clientes; `erro` em pedidos (WhatsApp caiu) e no pagamento (Mercado Pago fora); `fechada` no cardápio.

## Estrutura

```
src/lib/types.ts        tipos do domínio, iguais ao modelo de dados do blueprint (dinheiro em centavos)
src/lib/data/index.ts   camada de dados: hoje lê mock.ts, depois passa a ler o Supabase
src/lib/data/mock.ts    dados de exemplo da Hugo’s
src/lib/delivery.ts     faixa por km e cotação da entrega
src/lib/courier.ts      cálculo do fechamento do motoboy
src/app/loja/*          telas da loja
src/app/c/[loja]/*      telas do cliente
src/app/globals.css     tokens da marca (cores, fontes, espaços)
```

As telas nunca importam `mock.ts` direto, só `src/lib/data`. Quando o backend entrar, troca-se essa camada e as telas continuam iguais.

## Próximo passo

Fase 0 do backend: Supabase (Postgres, Auth, RLS por `tenant_id`), cadastro da loja e as tabelas do modelo.

Stack: Next.js 16 (App Router), React 19, TypeScript. Fontes Bricolage Grotesque e Instrument Sans via Fontsource.

## Mercado Pago

Pix e cartão de crédito online usam a API de Orders do Mercado Pago. O servidor do Fornum cria o pagamento (`/api/pagamentos/pix`, `/api/pagamentos/cartao`), a tela do Pix consulta `/api/pagamentos/[id]` a cada 4 s, e o Mercado Pago avisa em `/api/webhooks/mercadopago` (assinatura `x-signature` conferida).

Variáveis em `.env.example`. Sem `NEXT_PUBLIC_MP_PUBLIC_KEY` e `MP_ACCESS_TOKEN`, o cardápio não mostra Pix nem cartão e o servidor recusa pagamento online (regra em `onlinePayOn()`). Hoje a credencial é uma só (Hugo's); com mais lojas, cada uma conecta a própria conta por OAuth e só `mpCredentials()` muda.

Teste: no cartão, nome do titular `APRO` (aprovado) ou `OTHE` (recusado), CPF 12345678909, cartão Mastercard 5480 8328 0103 3311, CVV 123, validade 11/30.

Pendente até os pedidos irem para o banco: o total ainda vem da tela do cliente (o servidor só confere a soma dos itens); o webhook só registra o aviso.

## Login, equipe e níveis de acesso

- **Níveis:** Administrador (tudo, com verificação em 2 etapas obrigatória), Gerente (operação e financeiro; no cardápio só marca em falta; entrega só leitura; sem Configurações) e Cozinha (só o KDS). Regras em `src/lib/roles.ts`, aplicadas no `src/proxy.ts`, nas rotas e nas telas.
- **Equipe:** o Administrador convida em Configurações (e-mail e nível). O link `/convite/<código>` vale 7 dias e uma vez; a pessoa entra com Google (mesmo e-mail do convite) ou cria senha. O banco guarda só o hash do código.
- **Dono inicial:** `FORNUM_DONO` (e-mails separados por vírgula) vira Administrador no primeiro acesso, se o e-mail da conta estiver confirmado ou for Google.
- **Proteções:** Cloudflare Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, e a mesma chave secreta no captcha do Supabase), senha forte com checagem no Have I Been Pwned (k-anonimidade), 5 erros no mesmo e-mail travam 15 min, registro de acessos em `access_log`.
- **Esqueci a senha:** link do Supabase volta por `/auth/callback` para `/entrar/nova-senha`; trocar a senha encerra as outras sessões.
- **Chaves:** `SUPABASE_SERVICE_ROLE_KEY` (criar a conta de quem aceita convite com senha) vem da integração Supabase da Vercel.
