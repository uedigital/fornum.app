#!/bin/sh
# Atendente ligado ao WhatsApp, de ponta a ponta: Graph falso, API da Anthropic e Google Maps falsos e um banco
# temporário. Derruba só o que subiu. Antes: npm run build (sem NEXT_PUBLIC_MP_PUBLIC_KEY). Portas 3100, 3201 e 3998.
set -e
cd "$(dirname "$0")/../.."
DB=fornum_atd_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export META_APP_ID=123456 META_APP_SECRET=segredo-de-teste WHATSAPP_ES_CONFIG_ID=config-de-teste WHATSAPP_VERIFY_TOKEN=verifica-teste
export WHATSAPP_GRAPH_BASE=http://127.0.0.1:3998 WHATSAPP_ES_SIMULATE=1 WHATSAPP_PACE_MS=10
export ANTHROPIC_API_KEY=teste ANTHROPIC_BASE_URL=http://127.0.0.1:3201 ATENDENTE_ESPERA_MS=1000 FORNUM_DOMAIN=fornum.test
export GOOGLE_MAPS_API_KEY=teste GOOGLE_GEOCODE_BASE=http://127.0.0.1:3201 GOOGLE_ROUTES_BASE=http://127.0.0.1:3201
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset MP_ACCESS_TOKEN NEXT_PUBLIC_MP_PUBLIC_KEY
python3 scripts/whatsapp-teste/graph_falso.py & GRAPH=$!
python3 scripts/whatsapp-teste/apis_falsas.py & APIS=$!
trap 'kill $GRAPH $APIS 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
python3 scripts/whatsapp-teste/atendente.py
