# Fornum

Sistema de pedidos, entrega e cardápio para pizzarias. Primeiro cliente: Hugo’s Pizza (Novo Hamburgo/RS).

Esta etapa é o **front-end navegável**: todas as telas funcionam no navegador com dados de exemplo. Ainda não tem banco, login, Mercado Pago nem Google Maps de verdade.

## Rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000. A página inicial lista todas as telas e os estados de erro e vazio.

## Telas

**Loja (computador)**, em `/loja`:

- `pedidos`: kanban do turno com o WhatsApp da loja ao lado, aceite automático, coluna Em análise recolhível e o botão **Simular turno**, que faz pedidos chegarem e a cozinha andar sozinha.
- `entrega`: faixas de 1 km pela rota loja → cliente, com taxa do cliente, repasse do motoboy e saldo da loja; testador de endereço.
- `motoboys`: fechamento do turno (maior entre diária + repasses e o mínimo garantido) e acerto do dinheiro recebido.
- `cardapio`: categorias (arrastar para reordenar), produtos, preço promocional, disponível/em falta, meia a meia e complementos.
- `clientes`: busca e filtros por situação (recorrente, primeiro pedido, sumido, novo contato).
- `financeiro`: resultado do mês, compras por categoria e lançamento de nota fiscal (XML ou foto).

**Cliente (celular)**, em `/c/hugos-pizza`: cardápio, sacola, endereço com taxa pela rota, pagamento (Pix, crédito, débito pelo Mercado Pago; maquininha ou dinheiro na entrega), Pix com prazo de 15 min e pedido confirmado.

**Estados para testar** (parâmetro `?estado=`): `vazio` em pedidos, motoboys e clientes; `erro` em pedidos (WhatsApp caiu) e no pagamento (Mercado Pago fora); `recusado` no pagamento; `vencido` no Pix; `fechada` no cardápio.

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
