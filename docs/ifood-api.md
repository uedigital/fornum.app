# API do iFood (Merchant API), referência para o Fornum

Fontes: trechos oficiais de developer.ifood.com.br vistos pela busca (o site recusa leitura direta) e integrações abertas no GitHub.
"Conferir" = não visto na documentação oficial; confirmar no primeiro teste com a conta de desenvolvedor.

## Base e autenticação (app centralizado)
- Base: `https://merchant-api.ifood.com.br` (oficial).
- Token: `POST /authentication/v1.0/oauth/token`, `Content-Type: application/x-www-form-urlencoded`, campos `grantType=client_credentials`, `clientId`, `clientSecret` (oficial). JSON é recusado com 415.
- Resposta: `accessToken`, `type`, `expiresIn` (segundos). Token vale 6 horas por padrão. App centralizado não recebe refresh token (oficial). Renovar ~60 s antes de vencer.
- Usar: `Authorization: Bearer <accessToken>`.
- Credenciais do app: variáveis `IFOOD_CLIENT_ID` e `IFOOD_CLIENT_SECRET` na Vercel. Nunca no código nem no banco.

## Vínculo da loja
- A loja autoriza o app no Portal do Parceiro (login com perfil Gestor). Depois o app enxerga a loja.
- Listar lojas do app: `GET /merchant/v1.0/merchants` (conferir). Status da loja: `GET /merchant/v1.0/merchants/{merchantId}/status` (conferir).
- No Fornum, o Administrador cola o ID da loja do iFood (merchantId) e o Fornum confere se o app tem acesso.

## Eventos
- Polling: `GET /events/v1.0/events:polling` a cada 30 s (oficial; é requisito de homologação e mantém a loja online). Intervalo menor dá 429.
- Header `x-polling-merchants: id1,id2` para filtrar lojas (obrigatório acima de 500 lojas; usar sempre). Filtros por tipo/grupo removem (auto-ACK) eventos fora do filtro: não usar filtro de tipo.
- Resposta: 200 com array de eventos, ou 204 sem eventos.
- ACK: `POST /events/v1.0/events/acknowledgment` com array `[{ "id": "<eventId>" }, ...]` (ou o payload recebido). Mandar ACK de todos os eventos recebidos, inclusive os ignorados, e só depois de gravar (oficial).
- Eventos ficam até 8 horas depois da entrega. O polling só devolve eventos sem ACK.
- Webhook (só app centralizado): o iFood faz POST no endpoint cadastrado no Portal do Desenvolvedor, um evento por requisição (aceitamos também array). Header `X-IFood-Signature` = HMAC-SHA256 do corpo bruto com o clientSecret, em hex (o exemplo oficial tem 64 caracteres hex; aceitamos também base64).
- Resposta do webhook: `202` em até 5 segundos (guia do webhook). A página de homologação fala em 30 s: valer o menor. Qualquer outro status ou demora conta como falha; o iFood tenta de novo por até 15 minutos e depois descarta.
- O webhook não substitui o ACK: webhook e polling são independentes. O polling continua ligado como reserva e é ele que manda o ACK dos eventos.
- Presença no webhook (`KEEPALIVE`, mais ou menos a cada 30 s): responder `202` com `{ "merchantIds": [...] }`, só as lojas que devem ficar online. Corpo vazio = todas as lojas do app online. O Fornum responde as lojas vinculadas. Conferir o formato da pergunta (`merchantIds`) no primeiro KEEPALIVE real.
- Estrutura do evento (oficial): `id`, `code`, `fullCode`, `orderId`, `merchantId`, `createdAt`, `salesChannel`, `metadata`.
- Códigos: PLC PLACED (novo pedido), CFM CONFIRMED, PRS PREPARATION_STARTED, RTP READY_TO_PICKUP, DSP DISPATCHED, CON CONCLUDED, CAN CANCELLED, CARF CANCELLATION_REQUEST_FAILED, HSD HANDSHAKE_DISPUTE (cliente pede cancelamento/negociação), HSS HANDSHAKE_SETTLEMENT. Outros códigos: gravar e dar ACK.

## Pedido
- Detalhes: `GET /order/v1.0/orders/{id}` (oficial).
- Campos usados (conferir nomes no primeiro pedido de teste):
  - `id`, `displayId` (número curto para a cozinha), `orderType` (DELIVERY, TAKEOUT, DINE_IN/INDOOR), `orderTiming` (IMMEDIATE, SCHEDULED), `createdAt`, `preparationStartDateTime`, `salesChannel`
  - `customer`: `name`, `phone.number`, `phone.localizer`, `documentNumber`
  - `delivery`: `mode`, `deliveredBy` (IFOOD ou MERCHANT), `deliveryDateTime`, `pickupCode`, `deliveryAddress` (`formattedAddress`, `streetName`, `streetNumber`, `neighborhood`, `complement`, `reference`, `city`, `state`, `postalCode`, `coordinates.latitude/longitude`)
  - `items[]`: `id`, `name`, `externalCode` (código PDV que a loja cadastrou no iFood), `quantity`, `unitPrice`, `optionsPrice`, `totalPrice`, `observations`, `options[]` (`name`, `externalCode`, `quantity`, `unitPrice`, `price`)
  - `total`: `subTotal`, `deliveryFee`, `benefits`, `additionalFees`, `orderAmount`
  - `payments`: `prepaid`, `pending`, `methods[]` (`method`, `type` ONLINE/OFFLINE, `value`, `cash.changeFor`, `card.brand`)
  - `benefits[]` com `sponsorshipValues` (IFOOD / MERCHANT)
  - `extraInfo`, `takeout.takeoutDateTime`, `schedule`
- Valores em reais (número decimal). No Fornum, guardar em centavos.

## Ações (todas `POST`, resposta 202; o resultado vem como evento no próximo polling/webhook)
- `/order/v1.0/orders/{id}/confirm`: obrigatório em até 8 minutos depois do PLACED (agendado: a partir de preparationStartDateTime). Senão o iFood cancela.
- `/order/v1.0/orders/{id}/startPreparation` (opcional).
- `/order/v1.0/orders/{id}/readyToPickup`: pronto. Em retirada (TAKEOUT) usar este, nunca dispatch.
- `/order/v1.0/orders/{id}/dispatch`: só quando DELIVERY com deliveredBy = MERCHANT, depois do readyToPickup.
- Cancelar: `GET /order/v1.0/orders/{id}/cancellationReasons` (critério de homologação: mostrar os motivos que o iFood devolve) e `POST /order/v1.0/orders/{id}/requestCancellation` com `{ "reason": "texto", "cancellationCode": "501" }`. Resultado: CAN (aceito) ou CARF (recusado).
- Regra: o estado oficial vem do evento, nunca da resposta HTTP.

## Homologação (oficial)
- Conta profissional com CNPJ, app testado no sandbox, Client ID/Secret de teste, loja de teste no ambiente do iFood.
- Requisitos funcionais vistos: consumo de eventos (webhook ou polling de 30 s), ACK de todos os eventos, deduplicação, confirmar em 8 min, motivos de cancelamento consultados na API, tratar pagamento, descontos, observações e troco.

## Pronto automático (Fornum, só iFood)
- N minutos depois do aceite (padrão 8, de 3 a 60, em `ifood_stores.ready_min`), o ciclo do polling marca o pedido como pronto e chama `readyToPickup`. Marcação manual antes, ou cancelamento, impede.
- Agendado: conta a partir de `preparationStartDateTime` (sem ele, 40 min antes do horário).
- Se o `readyToPickup` falhar, o pedido fica em Pronto com "Não avisado ao iFood" e há até 5 novas tentativas, uma por ciclo.
- Entrega pelo iFood: o DSP leva a Em entrega ("Entregador do iFood", sem motoboy, fora do acerto) e o CON finaliza.
- Reserva: sem o CON, depois de 60 minutos em Em entrega o quadro mostra "Finalizar" (Administrador e Gerente). Muda só no Fornum.
- O CON grava `concluded` no pedido ("Concluído no iFood"), mesmo que ele já estivesse finalizado. CAN depois disso ainda cancela.
- Entrega própria: o motoboy (link) ou a loja finalizam no Fornum, sem chamada ao iFood (não conhecemos ação de concluir na API).
- Sem pg_cron, o quadro ou a cozinha abertos puxam o ciclo (`GET /api/pedidos`, no máximo 1 vez a cada 30 s por servidor).

## Visto no teste real (01/01/2027, loja de teste)

- `confirm`, `readyToPickup` e `dispatch` por POST: 202 (a página de homologação escreve PUT; o guia de implementação, POST).
- Cancelamento antes e depois do aceite: CANCELLATION_REQUESTED e CANCELLED em cerca de 1 s.
- CONCLUDED chegou sozinho 24 min depois da saída num pedido e até 30 min em outro. Em produção, o guia fala em 4 h na entrega própria.
- Entrega própria: depois do aceite chega DELIVERY_DROP_CODE_REQUESTED. O código do cliente vai em `POST /orders/{id}/verifyDeliveryCode` (`{"code"}`); certo, o iFood conclui o pedido (pelo guia; falta ver com código real). Errado, respondeu 400.
- Saída sem motoboy: o mesmo `dispatch`, 202.
- A negociação só nasce de um pedido feito no app do iFood, com o cliente pedindo ajuda. O guia usa `/alternative`; conferir contra `/alternatives/{id}` no primeiro caso real.

## Negociação (HANDSHAKE_DISPUTE / HANDSHAKE_SETTLEMENT)
Fonte: guia oficial "Handshake platform", lido por cópia guardada. Os exemplos variam nos nomes: conferir no primeiro evento real.
- HSD traz em `metadata`: `disputeId`, `action`, `handshakeType`, `timeoutAction`, `message`, `expiresAt`, `alternatives[]` e `metadata` (`items`, `garnishItems`, `evidences`, `acceptCancellationReasons`).
- Responder uma vez só, em `/order/v1.0/disputes/{disputeId}`: `POST /accept` (`reason` só quando vier `acceptCancellationReasons`), `POST /reject` (`reason` de até 250 caracteres; não vale para atraso, `DELAY`) ou `POST /alternatives/{id}` (reembolso ou benefício com `amount`, ou mais tempo).
- Valores em texto, em centavos: `"1399"` = R$ 13,99. 422 = já respondida ou encerrada.
- HSS traz `status`: ACCEPTED, REJECTED, EXPIRED ou ALTERNATIVE_REPLIED (proposta enviada; depois vem outro com a decisão do cliente).
- Sem resposta até `expiresAt`, vale o `timeoutAction`. O iFood recomenda não automatizar a resposta: no Fornum quem responde é uma pessoa.
- No Fornum: tabela `ifood_disputes`, aviso no alto do quadro (também para pedido já finalizado). O reembolso não altera o total do pedido nos relatórios.
