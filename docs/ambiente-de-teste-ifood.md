# Fornum de teste (loja de teste do iFood)

O Fornum hoje atende uma loja só. Para os pedidos de teste do iFood não entrarem no quadro, no caixa e nos relatórios da Hugo's,
a loja de teste roda em outro projeto da Vercel, com outro banco. O código é o mesmo.

## Montar
1. Vercel: novo projeto, por exemplo `fornum-teste`, ligado a este repositório. Em Settings > Environments > Production, a branch a testar.
2. Supabase: um banco **novo**, criado pela aba Storage desse projeto. Nunca conectar o banco da Hugo's.
3. Variáveis desse projeto (Production):
   - `FORNUM_TESTE=1`: libera vincular a loja de teste. Só existe aqui.
   - `FORNUM_DONO`: e-mail do dono, que entra como Administrador.
   - `FORNUM_SECRET_KEY`: um texto longo e aleatório, diferente do de produção.
   - `IFOOD_CLIENT_ID` e `IFOOD_CLIENT_SECRET`: do aplicativo de teste **centralizado**.
   - Não copiar as chaves de WhatsApp, Mercado Pago, pixels, CRM e e-mail da produção. Sem elas, nada sai para cliente de verdade.
   - Deixar `FORNUM_DOMAIN` vazio: o endereço é o `.vercel.app` do projeto.
4. Publicar de novo depois de gravar as variáveis. Sem isso, o login responde "Esta conta não faz parte da equipe desta loja", porque a versão no ar ainda não conhece o `FORNUM_DONO`.
5. Supabase do teste > Authentication > Users: criar o usuário com o mesmo e-mail do `FORNUM_DONO`, com "Auto confirm" marcado.

## Ligar ao iFood
1. Portal do Desenvolvedor > aplicativo de teste (C) > Webhook: URL `https://<projeto>.vercel.app/api/ifood/webhook`, categoria FOOD, ligar e salvar.
2. Fornum de teste > Integrações > iFood: colar o ID (UUID) da loja de teste.
3. Conferir o primeiro KEEPALIVE: o formato da pergunta e se a loja aparece online.
4. Portal > Pedidos de teste: gerar pedidos e percorrer aceite, pronto, saída, conclusão, cancelamento e negociação.

## Trava
O Fornum recusa vincular uma loja do iFood cujo nome começa com "Teste" quando está na Vercel sem `FORNUM_TESTE=1`.
As credenciais do aplicativo de teste nunca vão para o projeto de produção.

## Conferir no teste de verdade
- `readyToPickup` e `dispatch`: a página de homologação pede `PUT`, a referência e este código usam `POST`.
- Negociação: nomes dos campos do evento (`docs/ifood-api.md`).

## Antes de juntar na main
O build já cria as tabelas no banco. Por isso esta branch só é publicada em projeto com `FORNUM_TESTE=1` (`ignoreCommand` no `vercel.json`; ali o `VERCEL_ENV` não chega como `production`): uma prévia no projeto da Hugo's mudaria o banco dela se usar o mesmo endereço.
**Tirar o `ignoreCommand` ao juntar na main**: com ele, a produção da Hugo's deixa de publicar.
