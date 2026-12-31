#!/bin/sh
# Sobe o Graph falso e o Fornum (porta 3100) num banco temporário, roda o teste e derruba só o que subiu.
# Antes: npm run build. Uso: PGADMIN="-h /tmp -p 5433" scripts/whatsapp-teste/rodar.sh
set -e
cd "$(dirname "$0")/../.."
DB=fornum_wa_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export META_APP_ID=123456 META_APP_SECRET=segredo-de-teste WHATSAPP_ES_CONFIG_ID=config-de-teste WHATSAPP_VERIFY_TOKEN=verifica-teste
export WHATSAPP_GRAPH_BASE=http://127.0.0.1:3998 WHATSAPP_ES_SIMULATE=1 WHATSAPP_PACE_MS=10
export WHATSAPP_TEST_TOKEN=token-de-teste-meta WHATSAPP_TEST_PHONE_NUMBER_ID=200000000000009 WHATSAPP_TEST_WABA_ID=100000000000009
export IFOOD_CLIENT_ID=teste IFOOD_CLIENT_SECRET=segredo-ifood-teste
python3 scripts/whatsapp-teste/graph_falso.py & GRAPH=$!
setsid node node_modules/next/dist/bin/next start -p 3100 > /tmp/fornum-wa-3100.log 2>&1 & APP=$!
trap 'kill $GRAPH 2>/dev/null; kill -- -$APP 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3100/privacidade && break; sleep 0.5; done
python3 scripts/whatsapp-teste/teste.py
