#!/bin/sh
# Comandas das mesas no banco: login falso, Fornum (porta 3500, ou PORTA=) e banco temporário.
# Derruba só o que subiu. Antes: npm run build. Uso: scripts/mesas-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
export PORTA=${PORTA:-3500}
DB=fornum_mesas_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export SUPABASE_URL=http://127.0.0.1:3997 SUPABASE_ANON_KEY=chave-de-teste
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset MP_ACCESS_TOKEN NEXT_PUBLIC_MP_PUBLIC_KEY GOOGLE_MAPS_API_KEY
python3 scripts/clientes-teste/supabase_falso.py & AUTH=$!
setsid node node_modules/next/dist/bin/next start -p "$PORTA" > /tmp/fornum-mesas-$PORTA.log 2>&1 & APP=$!
trap 'kill $AUTH 2>/dev/null || true; kill -- -$APP 2>/dev/null || true; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:$PORTA/privacidade && break; sleep 0.5; done
python3 -u scripts/mesas-teste/teste.py
