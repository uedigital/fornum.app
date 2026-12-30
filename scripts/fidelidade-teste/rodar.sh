#!/bin/sh
# Cashback e roleta de ponta a ponta: login falso, Google Maps falso, Fornum (porta 3100) e banco temporário.
# Derruba só o que subiu. Antes: npm run build (sem NEXT_PUBLIC_MP_PUBLIC_KEY). Uso: scripts/fidelidade-teste/rodar.sh
set -e
cd "$(dirname "$0")/../.."
node --experimental-strip-types --no-warnings scripts/fidelidade-teste/regras.mjs
DB=fornum_fid_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export SUPABASE_URL=http://127.0.0.1:3997 SUPABASE_ANON_KEY=chave-de-teste
export GOOGLE_MAPS_API_KEY=teste GOOGLE_GEOCODE_BASE=http://127.0.0.1:3201 GOOGLE_ROUTES_BASE=http://127.0.0.1:3201
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset MP_ACCESS_TOKEN NEXT_PUBLIC_MP_PUBLIC_KEY
python3 scripts/clientes-teste/supabase_falso.py & AUTH=$!
python3 scripts/whatsapp-teste/apis_falsas.py & APIS=$!
setsid node node_modules/next/dist/bin/next start -p 3100 > /tmp/fornum-fid-3100.log 2>&1 & APP=$!
trap 'kill $AUTH $APIS 2>/dev/null || true; kill -- -$APP 2>/dev/null || true; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3100/privacidade && break; sleep 0.5; done
python3 -u scripts/fidelidade-teste/teste.py
