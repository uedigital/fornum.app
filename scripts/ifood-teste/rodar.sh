#!/bin/sh
# Sobe o iFood falso e o Fornum (porta 3500) num banco temporário, roda o teste e derruba só o que subiu.
# Antes: npm run build. Uso: scripts/ifood-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
DB=fornum_ifood_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
# VERCEL_ENV=development: liga a trava da loja de teste sem exigir login
export VERCEL_ENV=development
export IFOOD_CLIENT_ID=app-ifood IFOOD_CLIENT_SECRET=segredo-ifood-teste IFOOD_API_BASE=http://127.0.0.1:3996 IFOOD_POLL_MIN_MS=0
python3 scripts/ifood-teste/api_falsa.py 3996 & MOCK=$!
setsid node node_modules/next/dist/bin/next start -p 3500 > /tmp/fornum-ifood-3500.log 2>&1 & APP=$!
trap 'kill $MOCK 2>/dev/null; kill -- -$APP 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3500/privacidade && break; sleep 0.5; done
python3 scripts/ifood-teste/teste.py
