# Atendente do WhatsApp

Motor em `src/lib/atendente/`. Ele não envia nada: recebe a mensagem e devolve os textos. Quem liga com o WhatsApp é `src/lib/whatsapp/atendente.ts`.

## Variáveis

| Variável | Para quê |
| --- | --- |
| `ANTHROPIC_API_KEY` | Obrigatória. Só no servidor. Sem ela o atendente fica desligado. |
| `ATENDENTE_MODEL` | Opcional. Padrão `claude-haiku-5-5`. Para o custo aparecer, o modelo precisa estar em `PRECOS` (motor.ts). |
| `FORNUM_DOMAIN` | Com ele os links saem como `loja.dominio/s/<id>`. |
| `FORNUM_URL` | Sem domínio, endereço base dos links (na Vercel cai em `VERCEL_PROJECT_PRODUCTION_URL`). |

## No WhatsApp

- O webhook grava a mensagem e marca como pendente (`wa_messages.atendente_pendente`). O atendente roda depois da resposta (`after()`), também chamado pelo cron e pelo quadro aberto.
- Uma resposta por vez por contato (trava em `wa_contacts.atendente_trava`). Ele espera 3 s (`ATENDENTE_ESPERA_MS`) e responde junto o que chegar em sequência. Repetição é descartada pelo `wamid`.
- Só responde com o atendente ligado, a chave configurada, o número conectado e dentro da janela de 24 h.
- A resposta sai pela fila `wa_outbox` (tipo `atendente`), em ordem, e aparece na conversa com a origem "atendente automático".
- Áudio, foto, localização, documento, vídeo e contato: não são interpretados. Avisa que vai chamar alguém e faz o handoff. Figurinha e reação são ignoradas.
- SAIR, PARAR e CANCELAR ficam só com o tratamento de descadastro.
- Resposta de uma pessoa (painel do Fornum ou app do celular) pausa o atendente pelas horas dos Ajustes.
- Depois do handoff ele fica em silêncio até alguém marcar como resolvida (quadro ou aba Atendente), ou até alguém responder e o prazo de silêncio passar.
- Pix e cartão pelo app só são citados com `MP_ACCESS_TOKEN` e `NEXT_PUBLIC_MP_PUBLIC_KEY`. Sem Google Maps, a resposta sobre entrega é a mesma do cardápio.
- O endereço informado na conversa vai guardado com a sacola (nunca no link). O cardápio preenche o campo e calcula a distância e a taxa de novo.
- Custo no painel: IA mais as mensagens do atendente acima de 1.000 por mês (preços em `src/lib/whatsapp/types.ts`).

Testes de ponta a ponta: `scripts/whatsapp-teste/rodar-atendente.sh` (depois de `npm run build`, sem as variáveis do Mercado Pago).

## Limites e guarda

6 chamadas ao modelo por mensagem, 1.500 caracteres por mensagem, 20 mensagens de histórico, 60 respostas por conversa em 24 h. Conversas, execuções e sacolas são apagadas após 90 dias; a sacola do link vale 24 h.
