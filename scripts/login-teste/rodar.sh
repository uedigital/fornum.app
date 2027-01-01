#!/bin/sh
# Telas de entrada sem rolagem em vários tamanhos de janela: Fornum (porta 3510), login falso (3996) e banco temporário.
# Derruba só o que subiu. Faz o próprio build (o botão do Google e o Turnstile precisam de chaves de teste no build).
# Uso: scripts/login-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
DB=fornum_login_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export SUPABASE_URL=http://127.0.0.1:3996 SUPABASE_ANON_KEY=teste NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
unset TURNSTILE_SECRET_KEY FORNUM_DOMAIN
APP= FALSO=
trap '[ -n "$APP" ] && kill -- -$APP 2>/dev/null; [ -n "$FALSO" ] && kill $FALSO 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
python3 scripts/login-teste/supabase_falso.py & FALSO=$!
npm run build > /tmp/fornum-login-build.log 2>&1
setsid node node_modules/next/dist/bin/next start -p 3510 > /tmp/fornum-login-3510.log 2>&1 & APP=$!
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3510/privacidade && break; sleep 0.5; done
python3 -u scripts/login-teste/teste.py
