#!/bin/sh
# Página de vendas e contato: Fornum (porta 3507, ou PORTA=), CRM falso e banco temporário.
# Derruba só o que subiu. Antes: npm run build. Uso: scripts/vendas-teste/rodar.sh (Postgres local na porta 5433)
set -e
cd "$(dirname "$0")/../.."
export PORTA=${PORTA:-3507}
DB=fornum_vendas_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export UE_CRM_LEAD_URL=http://127.0.0.1:3301/lead UE_CRM_TOKEN=token-teste
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
setsid node node_modules/next/dist/bin/next start -p "$PORTA" > /tmp/fornum-vendas-$PORTA.log 2>&1 & APP=$!
trap 'kill -- -$APP 2>/dev/null || true; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
trap 'exit 1' INT TERM
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:$PORTA/privacidade && break; sleep 0.5; done
python3 -u scripts/vendas-teste/teste.py
