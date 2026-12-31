#!/bin/sh
# Novo pedido, barra do pedido no painel e botões de WhatsApp: login e Google Maps falsos, Fornum
# (porta 3506, ou PORTA=) e banco temporário. Derruba só o que subiu. Antes: npm run build.
# Uso: scripts/lancar-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
export PORTA=${PORTA:-3506}
DB=fornum_lancar_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export SUPABASE_URL=http://127.0.0.1:3997 SUPABASE_ANON_KEY=chave-de-teste
export GOOGLE_MAPS_API_KEY=chave-de-teste GOOGLE_GEOCODE_BASE=http://127.0.0.1:3993 GOOGLE_ROUTES_BASE=http://127.0.0.1:3993
# API do WhatsApp ligada; a loja só fica "conectada" quando o teste grava a conta no banco
export META_APP_ID=123456 META_APP_SECRET=segredo-de-teste WHATSAPP_ES_CONFIG_ID=config-de-teste WHATSAPP_VERIFY_TOKEN=verifica-teste WHATSAPP_GRAPH_BASE=http://127.0.0.1:3993
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset MP_ACCESS_TOKEN NEXT_PUBLIC_MP_PUBLIC_KEY
python3 scripts/clientes-teste/supabase_falso.py & AUTH=$!
python3 scripts/lancar-teste/mapa_falso.py & MAPA=$!
setsid node node_modules/next/dist/bin/next start -p "$PORTA" > /tmp/fornum-lancar-$PORTA.log 2>&1 & APP=$!
trap 'kill $AUTH $MAPA 2>/dev/null || true; kill -- -$APP 2>/dev/null || true; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:$PORTA/privacidade && break; sleep 0.5; done
python3 -u scripts/lancar-teste/teste.py
