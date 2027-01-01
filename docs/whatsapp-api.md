# WhatsApp Cloud API no Fornum

Referência usada na integração (consulta em 30/12/2026). O que a documentação oficial não confirmou está marcado com **conferir**: o código aceita variações nesses pontos, mas é preciso testar com a Meta de verdade.

## Modelo de operação

- O Fornum é o app da Meta (Tech Provider). Cada loja conecta a própria conta pelo Embedded Signup, no fluxo de **coexistência**: o número continua no app WhatsApp Business do celular e passa a funcionar também pela API.
- Graph API `v25.0` (trocável por `WHATSAPP_GRAPH_BASE`).
- Token do negócio de cada loja: Vault (`whatsapp_token`). Variáveis do app: só no servidor.

## Conexão

1. No navegador, SDK do Facebook e `FB.login` com `config_id`, `response_type: "code"`, `override_default_response_type: true` e `extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" }`.
2. O evento `WA_EMBEDDED_SIGNUP` devolve `waba_id` (e às vezes `phone_number_id`; no fim da coexistência pode vir só o `waba_id`, **conferir**). Sem ele, o Fornum procura o número em `GET /{waba}/phone_numbers`.
   - App já autorizado antes ("Você vinculou Fornum anteriormente"): a Meta devolve só o `code`, sem o evento. A tela espera 4 s e envia o `code`; o servidor lê as contas em `GET /debug_token` (`data.granular_scopes`, `whatsapp_business_management`, `target_ids`), ignora a de teste (+1 555) se houver outra e, com mais de uma, mostra a lista. O token fica cifrado no servidor por até 10 minutos até a escolha.
3. Servidor: `GET /oauth/access_token?client_id&client_secret&code` (o código vale cerca de 30 s), `POST /{waba}/subscribed_apps`.
4. Sincronização, nas primeiras 24 h e uma vez cada: `POST /{phone_number_id}/smb_app_data` com `smb_app_state_sync` e depois `history` (até 180 dias, se a loja aceitar compartilhar).
5. **Não** chamar `/register` em número em coexistência.

`sessionInfoVersion` e `extras` no Embedded Signup v4: a página de versões mostra `extras: {}` com `featureType` opcional, e a de coexistência ainda usa `sessionInfoVersion: "3"`. **Conferir** no primeiro teste real. Existe uma v5 em que a coexistência é o padrão. v2 e v3 saem do ar em 15/10/2026.

## Validade do token e reconexão

A configuração do Embedded Signup usada no Fornum gera token de usuário do sistema que **expira em 60 dias**.

- Na troca do code, a validade vem de `expires_in`. Sem ele, de `GET /debug_token?input_token=<token>&access_token=<app_id>|<app_secret>` (`data.expires_at`; 0 = não expira, sem aviso). Se nada responder, 60 dias a partir da conexão. Fica em `wa_accounts.token_expira_em` (nulo = não expira). Conexões anteriores à coluna recebem `connected_at` + 60 dias.
- O cartão em Integrações mostra "Conexão válida até DD/MM/AAAA". Nos últimos 10 dias, aviso com o botão **Reconectar**; no quadro de pedidos, aviso só para o Administrador.
- Vencido, ou envio recusado com o **código 190** (`wa_accounts.precisa_reconectar`), o cartão e o quadro mostram o erro.
- Reconectar abre o mesmo Embedded Signup. Precisa ser a mesma conta e o mesmo número: só o token e a validade mudam, as conversas ficam e a sincronização não é pedida de novo. Para trocar de número, desconectar antes.
- Mensagem que falhou com 190 não é reenviada depois da reconexão. A resposta do atendente vira conversa para uma pessoa.
- Não há aviso fora do Fornum (e-mail ou WhatsApp): a loja só vê se abrir o painel.

**Conferir** com a Meta de verdade: se o Embedded Signup em coexistência devolve o `code` e o evento `FINISH` ao refazer a conexão de um número que já está ligado.

## Limites da coexistência

- App WhatsApp Business 2.24.17 ou mais novo.
- 20 mensagens por segundo.
- Grupos não passam pela API. O número não pode ser "desregistrado" pela API.
- Para desfazer pelo celular: WhatsApp Business > Configurações > Conta > Plataforma do WhatsApp Business (chega `account_update` com `PARTNER_REMOVED`).

## Webhook

`GET /api/whatsapp/webhook` confirma com `WHATSAPP_VERIFY_TOKEN`. `POST` confere `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru com `META_APP_SECRET`), grava o evento, responde 200 e processa depois.

Campos a assinar: `messages`, `message_template_status_update`, `account_update`, `history`, `smb_app_state_sync`, `smb_message_echoes`, `user_preferences`.

**Conferir** o formato exato de `history`, `smb_message_echoes`, `smb_app_state_sync` e `user_preferences`, e os identificadores de usuário sem telefone (business-scoped user id): o Fornum hoje identifica o contato pelo telefone.

Mídia: só o tipo, o id e a legenda são guardados. O arquivo não é baixado.

## Envio

- `POST /{phone_number_id}/messages`.
- Texto livre: só até 24 h depois da última mensagem do cliente (erro 131047). Fora disso, só modelo aprovado.
- Modelos (`POST /{waba}/message_templates`, `pt_BR`, nome com minúsculas, números e `_`):
  - Utilidade: `fornum_pedido_confirmado`, `fornum_pedido_saiu`, `fornum_pedido_pronto`, `fornum_pedido_cancelado`.
  - Marketing: criados pelo dono em Clientes > Campanhas, com rodapé "Responda SAIR para não receber mais." e botão opcional para o cardápio com UTM.
- Se o nome já existe, o Fornum consulta o modelo que está lá (**conferir** a resposta real para duplicado).
- Erros tratados: 131047 (janela), 131050 (parou de receber marketing), 130429 (limite de envio). A Meta também limita marketing por pessoa (131049) e o volume de conta nova (250 ou 2.000 por 24 h): **conferir** no WhatsApp Manager antes de campanha grande.

## Preços (Brasil, por mensagem entregue)

A Meta mudou a cobrança em **01/10/2026**: mensagens de atendimento (dentro das 24 h) passaram a ser cobradas, com 1.000 gratuitas por número por mês, e modelos de utilidade passaram a ser cobrados também dentro da janela.

| Categoria | Usado nas telas | Tabela oficial em reais | Situação |
| --- | --- | --- | --- |
| Utilidade e atendimento | US$ 0,0078 (cerca de R$ 0,04) | R$ 0,0350 | conferido em 01/01/2027 |
| Marketing | US$ 0,0718 (R$ 0,32 na estimativa da tela) | R$ 0,3217 | conferido em 01/01/2027 |

Fonte: calculadora oficial (https://whatsappbusiness.com/pt-br/products/platform-pricing/, Brasil, BRL). As 1.000 gratuitas valem só para atendimento, não para utilidade nem marketing. Há cobrança em reais desde 01/07/2026. A loja precisa cadastrar forma de pagamento no WhatsApp Manager; sem isso as mensagens param. Os valores das telas são estimativas e ficam num lugar só, `src/lib/whatsapp/types.ts` (`MARKETING_CENTS`, `SERVICE_CENTS`, `SERVICE_USD`, `SERVICE_FREE_PER_MONTH`).

## Fila e repetição

`wa_outbox` guarda avisos, campanhas, as respostas do atendente e a resposta ao SAIR. Aviso vence em 3 horas. Falha passageira é repetida (1, 5, 15, 60 minutos..., até 8 vezes). Campanha sem resposta da Meta não é repetida, para não mandar duas vezes. Em produção com o Vault, o `pg_cron` do Supabase chama `/api/whatsapp/enviar` a cada minuto; o quadro aberto e os webhooks também adiantam a fila.

## Privacidade

Conversas e envios são apagados depois de 12 meses. Quem respondeu SAIR, PARAR ou CANCELAR continua marcado para não receber campanha.

## Modo de teste (vídeo do App Review)

Enquanto a Meta não aprova o App Review, o Embedded Signup não integra clientes. Para gravar o vídeo, o Fornum liga a loja ao **número de teste da Meta** (+1 555) com três variáveis. Elas são opcionais: o botão só aparece com as três (e com as quatro do app, já usadas na integração).

| Variável | O que é |
| --- | --- |
| `WHATSAPP_TEST_TOKEN` | Token de usuário do sistema com `whatsapp_business_management` e `whatsapp_business_messaging` |
| `WHATSAPP_TEST_PHONE_NUMBER_ID` | Phone number ID do número de teste |
| `WHATSAPP_TEST_WABA_ID` | ID da conta do WhatsApp Business (WABA) de teste |

O token fica só na variável: não vai para o banco nem para o navegador. O botão aparece para o Administrador de **qualquer loja**, e o número só liga a uma por vez: **apague as três variáveis depois de gravar** (antes, desconecte o número na tela).

### Passo a passo do dono

1. Em developers.facebook.com, abra o app do Fornum > WhatsApp > **Configuração da API**. Copie o **Phone number ID** e o **WhatsApp Business Account ID** do número de teste.
2. Na mesma tela, em "Para" (destinatários), adicione o seu celular e confirme o código recebido.
3. Em business.facebook.com > Configurações do negócio > Usuários > **Usuários do sistema**, crie um usuário com função de administrador.
4. Em **Atribuir ativos**, dê a ele o app Fornum (controle total) e a conta do WhatsApp de teste (controle total).
5. **Gerar token**: escolha o app Fornum, validade **nunca expira**, permissões `whatsapp_business_management` e `whatsapp_business_messaging`. Copie o token.
6. Na Vercel > projeto > Settings > Environment Variables, cole as três variáveis (Production) e faça **Redeploy**.
7. Confira no app da Meta > WhatsApp > Configuração que o webhook aponta para `https://<domínio>/api/whatsapp/webhook` e que o campo `messages` está assinado.
8. No Fornum > Integrações > WhatsApp, clique em **Conectar número de teste da Meta**.

Se a mensagem sai mas a resposta do celular não aparece em Conversas, confira o item 7 e se o app está publicado (Live): app não publicado pode receber só os webhooks de teste do painel (**conferir**).

Fora da janela de 24 h só sai modelo: use **Enviar hello_world** (no cartão ou na conversa). Os avisos de pedido e as campanhas usam modelos criados na conta de teste e só saem depois de aprovados (botão **Atualizar aprovação**).

### Roteiro do vídeo (cerca de 2 minutos)

Grave a tela do computador com o celular visível (espelhado ou filmado ao lado). Se a Meta pedir um vídeo por permissão, corte nos pontos indicados.

`whatsapp_business_messaging`:

1. Entre no Fornum com o login de Administrador.
2. Integrações > WhatsApp > **Conectar número de teste da Meta**.
3. Digite o seu celular e clique em **Enviar hello_world**.
4. Mostre a mensagem chegando no celular.
5. Responda pelo celular.
6. Pedidos > Conversas: mostre a resposta chegando, responda pelo Fornum e mostre chegando no celular.

`whatsapp_business_management`:

1. Integrações > WhatsApp: mostre o número, o nome, os modelos de aviso e **Atualizar aprovação**.
2. Clientes > Campanhas no WhatsApp: crie um modelo, clique em **Enviar para aprovação** e mostre o estado dele.

## Testar sem a Meta

```
npm run build
scripts/whatsapp-teste/rodar.sh
```

Sobe um Graph falso (porta 3998), o Fornum (porta 3100) num banco temporário do Postgres local (porta 5433) e derruba o que subiu. `WHATSAPP_ES_SIMULATE=1` faz o botão de conectar simular o Embedded Signup; é ignorado quando `VERCEL_ENV=production`. `scripts/whatsapp-teste/webhooks.py` dispara webhooks assinados à mão.

## Fontes

Em `developers.facebook.com/documentation/business-messaging/whatsapp/`:

- `embedded-signup/onboarding-business-app-users`
- `embedded-signup/implementation`
- `embedded-signup/versions/`
- `embedded-signup/onboarding-customers-as-a-tech-provider`
- `pricing` e `pricing/non-template-messages/`
- `templates/overview`
- `webhooks/reference/` (`messages/status`, `message_template_status_update`, `history`, `smb_message_echoes`, `smb_app_state_sync`)
