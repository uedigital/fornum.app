#!/bin/sh
# Endereço público da loja (hugopizza.fornum.test) e 301 do antigo: Fornum (porta 3509) e banco temporário.
# Derruba só o que subiu. Antes: npm run build. Uso: scripts/endereco-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
DB=fornum_end_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste FORNUM_DOMAIN=fornum.test
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset SUPABASE_URL NEXT_PUBLIC_SUPABASE_URL MP_ACCESS_TOKEN NEXT_PUBLIC_MP_PUBLIC_KEY GOOGLE_MAPS_API_KEY
setsid node node_modules/next/dist/bin/next start -p 3509 > /tmp/fornum-end-3509.log 2>&1 & APP=$!
trap 'kill -- -$APP 2>/dev/null || true; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3509/privacidade && break; sleep 0.5; done
python3 -u scripts/endereco-teste/teste.py
