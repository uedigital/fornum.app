# Integração com a 99Food

Levantamento de 30/12/2026. O que não foi possível confirmar na fonte está marcado com **conferir**. Nada foi testado ainda contra a 99Food de verdade: os testes usam uma API falsa (`scripts/99food-teste`).

## Fontes

- [P] Portal oficial 99Food Open Platform: https://developer-food.99app.com/pt-BR/openapi (abas Common e Food; seções Integration Guide, Homologation, Open Delivery Protocol). A página só carrega com JavaScript; foi lida no navegador.
- [A] Perfil da 99Food no Open Delivery: https://aderentes.opendelivery.com.br/companies/68f696345e89f79a1563008a
- [3] Terceiro (PR público `biielFranca/hamburgueria-dispatch` #5). Não é fonte oficial.

## Decisão: Open Delivery

A 99Food oferece dois protocolos para comida: o próprio ("99Food Protocol", que ela recomenda) e o Open Delivery da Abrasel [P]. Usamos o **Open Delivery** porque os pedidos, o andamento, o cancelamento e o código de entrega estão todos nele, e o mesmo código serve para a Keeta depois (basta mais uma configuração em `src/lib/delivery-apps`).

O que se perde em relação ao protocolo próprio [P, Introduction do Open Delivery]: endpoints de loja, API financeira, vínculo de loja por endpoint, complementos em vários níveis, atualização de um item só. Nada disso é usado hoje.

Perfil de aderente [A]: Pedidos "Pronto para integrar", Merchant "Pronto", Logística "Em desenvolvimento", sandbox próprio, eventos por webhook e polling.

## Acesso

- Endereço base: `https://openapi.99food.com/v4/opendelivery` [P].
- `POST /oauth/token` com `grant_type=client_credentials`, `client_id` = `AppID_AppShopId` e `client_secret` = segredo do app [P]. **O token é por loja.** Resposta `{access_token, token_type, expires_in}`; `expires_in` em segundos.
- Corpo em `x-www-form-urlencoded`: **conferir** (a página não diz; é o usual do padrão).
- No Fornum o AppShopId é sempre o endereço (slug) da loja. Assim uma loja não consegue apontar para os pedidos de outra.
- "Cada loja só pode estar ligada a um app de produção" [P] (confirma a restrição de um app por integradora).
- O vínculo da loja ao app é feito na 99Food: tela de autorização e endpoint do protocolo próprio, em lote no Application Management, ou por e-mail ao especialista de API com país, app_id, shop_id e app_shop_id [P].

## Eventos

- Webhook "New Order Event Notification" [P]: cabeçalhos `X-App-Id`, `X-App-MerchantId`, `X-App-Signature` (HMAC-SHA256 do corpo com o client secret). Corpo: `eventId, eventType, orderId, orderURL, createdAt, sourceAppId`. Resposta 204.
  - Codificação da assinatura: **conferir** (o Fornum aceita hex e base64).
  - Se o webhook dispara mesmo no Open Delivery: **conferir**. A introdução diz que o protocolo trabalha por polling, e [3] diz o mesmo. Por isso os dois caminhos existem.
  - Qual valor vem em `X-App-MerchantId`: **conferir**. O Fornum aceita o `merchant.id` visto nos pedidos ou o AppShopId; se não reconhecer, responde 204 e o polling pega o evento.
- Polling `GET /v1/events:polling` [P]: `eventType` (lista) e `fromTime` obrigatórios; 200 com a lista ou 204. A página lista os dois como "Body Parameters" de um GET: o Fornum manda na query, **conferir**. Tipo não pedido é confirmado sozinho e some, então o Fornum pede todos.
- `POST /v1/events/acknowledgment` com `[{id, orderId, eventType}]`; 202 [P].
- Tipos: `CREATED, CONFIRMED, READY_FOR_PICKUP, DISPATCHED, DELIVERED, CONCLUDED, CANCELLATION_REQUESTED, CANCELLATION_REQUEST_DENIED, CANCELLED, ORDER_CANCELLATION_REQUEST, CANCELLED_DENIED` [P].

## Pedido

`GET /v1/orders/{orderId}` [P]: `displayId`, `type` (DELIVERY ou TAKEOUT), `createdAt`, `orderTiming`, `merchant`, `items[]` com `options[]`, `otherFees[]` (DELIVERY_FEE, SERVICE_FEE, TIP), `discounts[]` com `sponsorshipValues` (MARKETPLACE, MERCHANT, CHAIN), `total` (itemsPrice, otherFees, discount, orderAmount), `payments` (pending, methods com PREPAID ou PENDING e changeFor), `customer`, `delivery` (deliveredBy MERCHANT ou MARKETPLACE, endereço, pickupCode), `extraInfo`.

- Valores em reais decimais dentro de `{value, currency}`: **conferir** com o pedido de teste.
- Observação do item: a homologação cita `specialInstructions`, que não está na tabela de campos. **conferir**.
- Os ids são inteiros de 64 bits: o Fornum transforma em texto antes de ler o JSON.
- `extraInfo` separado por `;`: `localizador`, `código de retirada`, `precisa de talheres` [P, Homologation].

## Ações

Todas em `POST /v1/orders/{id}/...` [P]:

| Ação | Quando | Observação |
|---|---|---|
| `confirm` | aceitar | corpo `{createdAt, orderExternalCode}`; 422 se já foi confirmado |
| `readyForPickup` | Pronto | |
| `dispatch` | saiu com motoboy da loja | |
| `delivered` | entregue | só entrega da loja |
| `pickedUp` | cliente retirou | só retirada |
| `requestCancellation` | loja cancela | `{reason, code, mode: MANUAL}`; o resultado vem por evento |
| `acceptCancellation` / `denyCancellation` | 99 pede o cancelamento | recusar usa `DISH_ALREADY_DONE` ou `OUT_FOR_DELIVERY` |
| `validateCode?deliveryCode=` | motoboy digita o código | síncrono, 200 = certo |

Aceitar, pronto, saída e entregue valem no Fornum assim que a 99Food responde 202. Se ela emite eventos para as próprias ações, é **conferir**; quando emite, o status só anda para a frente. O cancelamento só vale quando o evento `CANCELLED` chega.

Formato do código de entrega (quantos números e se todo pedido de entrega da loja tem um): **conferir**. O motoboy aceita de 4 a 8 números e pode finalizar sem código, com justificativa.

## Regras no Fornum

- Código `99-<displayId>`. Mesmo quadro e mesmo fluxo dos outros pedidos.
- Venda da loja: itens menos o desconto que a loja (ou a rede) banca, mais a taxa de entrega só quando o motoboy é da loja. Taxa de serviço e desconto da 99 ficam fora.
- A receber na porta: `payments.pending`, só na entrega da loja ou retirada. Na entrega da 99 o pedido aparece como resolvido por ela.
- Código de entrega ao motoboy da 99 não é mostrado (regra da homologação).
- Cardápio separado; o par com o cardápio do Fornum é por código externo ou nome. Preço sempre o da 99Food.
- Aceite automático e pronto automático começam **desligados**.
- Comissão em Financeiro > Custos.

## O que o dono faz

1. Criar a conta de parceiro no portal e passar pela qualificação.
2. Criar o app de teste e a loja de teste (protocolo Open Delivery) e cadastrar o webhook `https://www.fornum.com.br/api/99food/webhook`.
3. Homologar: 5 pedidos de teste na loja de teste (Goiânia, Avenida T 2, 1922, Setor Bueno, 74215-010, lat -16.6918214, lon -49.2811349, cardápio com 5 itens ou mais), enviando número do pedido e foto da tela pelo formulário https://forms.gle/3mhuWCxPbgNbLPHP6.
   1. Entrega da loja em dinheiro: confirmar, pronto, saiu, entregue.
   2. Entrega da loja cancelada pelo cliente antes do aceite (aceite automático desligado).
   3. Entrega da 99 em dinheiro: confirmar e pronto.
   4. Entrega da 99 cancelada pela loja: confirmar e cancelar, com a lista de motivos na tela.
   5. Retirada: confirmar, pronto, retirado, com o código de retirada na tela.
4. Criar o app de produção e definir na Vercel `FOOD99_CLIENT_ID` (AppID) e `FOOD99_CLIENT_SECRET`. `FOOD99_BASE_URL` só se o endereço mudar.
5. Pedir à 99Food o vínculo da loja com o AppShopId mostrado em Integrações e clicar em Vincular.

Suporte: 99FoodTechSupport@didiglobal.com [P].

## Conferir na homologação

Webhook e sua assinatura; parâmetros do polling; formato do token; unidade dos valores; campo da observação; formato do código de entrega; eventos das próprias ações; se o cliente cancelando manda `CANCELLED` (usado pelo Fornum) e o que a tela precisa mostrar além do aviso de cancelamento; troco no pedido cancelado; textos das telas exigidos pela homologação.
