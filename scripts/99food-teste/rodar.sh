#!/bin/sh
# Sobe a 99Food falsa e o Fornum (porta 3400) num banco temporário, roda o teste e derruba só o que subiu.
# Antes: npm run build. Uso: scripts/99food-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
DB=fornum_99_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export FOOD99_CLIENT_ID=app99 FOOD99_CLIENT_SECRET=segredo-99-teste FOOD99_BASE_URL=http://127.0.0.1:3997/v4/opendelivery FOOD99_POLL_MIN_MS=0
python3 scripts/99food-teste/api_falsa.py 3997 & MOCK=$!
setsid node node_modules/next/dist/bin/next start -p 3400 > /tmp/fornum-99-3400.log 2>&1 & APP=$!
trap 'kill $MOCK 2>/dev/null; kill -- -$APP 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3400/privacidade && break; sleep 0.5; done
python3 scripts/99food-teste/teste.py
