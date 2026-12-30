# Atendente do WhatsApp

Motor em `src/lib/atendente/`. Ele não envia nada: recebe a mensagem e devolve os textos.

## Variáveis

| Variável | Para quê |
| --- | --- |
| `ANTHROPIC_API_KEY` | Obrigatória. Só no servidor. Sem ela o atendente fica desligado. |
| `ATENDENTE_MODEL` | Opcional. Padrão `claude-haiku-5-5`. Para o custo aparecer, o modelo precisa estar em `PRECOS` (motor.ts). |
| `FORNUM_DOMAIN` | Com ele os links saem como `loja.dominio/s/<id>`. |
| `FORNUM_URL` | Sem domínio, endereço base dos links (na Vercel cai em `VERCEL_PROJECT_PRODUCTION_URL`). |

## Ligar ao webhook

```ts
import { historicoDaConversa, pausarPorRespostaHumana, responderMensagem } from "@/lib/atendente";

// mensagem de texto do cliente
const historico = await historicoDaConversa(storeSlug, waId); // ou o histórico do próprio webhook, sem a mensagem atual
const { mensagens, handoff } = await responderMensagem({ storeSlug, contato: { waId, nome }, historico, texto });
for (const m of mensagens) await enviar(waId, m); // na ordem
if (handoff) avisarEquipe(waId, handoff.motivo); // a conversa já fica marcada no painel

// alguém da loja respondeu (pelo Fornum ou pelo celular)
await pausarPorRespostaHumana(storeSlug, waId, textoDaLoja);
```

`responderMensagem` já confere se o atendente está ligado e se a conversa está pausada: nesses casos devolve `mensagens: []`. Com a conversa pausada, a mensagem do cliente é guardada no histórico.

## O que quem liga o WhatsApp precisa cuidar

- `waId` é o número como a Meta manda (`55` + DDD + número). É por ele, e nunca pelo texto, que o cliente vê os próprios pedidos.
- Responder `200` ao webhook logo e processar depois (`after()` do Next): a resposta leva alguns segundos.
- Descartar entregas repetidas pelo id da mensagem.
- Processar uma mensagem por vez por contato (e, se possível, juntar as que chegam em sequência).
- Só chamar para texto. Para áudio, foto ou localização, chamar alguém da loja.
- Eco das mensagens enviadas pelo próprio atendente não pode chegar em `pausarPorRespostaHumana`.
- Responder dentro da janela de 24 horas do WhatsApp.

## Limites e guarda

6 chamadas ao modelo por mensagem, 1.500 caracteres por mensagem, 20 mensagens de histórico, 60 respostas por conversa em 24 h. Conversas, execuções e sacolas são apagadas após 90 dias; a sacola do link vale 24 h.
