#!/bin/sh
# Importação de clientes de ponta a ponta: login falso, Fornum (porta 3100) e banco temporário.
# Derruba só o que subiu. Antes: npm run build. Uso: scripts/clientes-teste/rodar.sh
set -e
cd "$(dirname "$0")/../.."
DB=fornum_imp_$$
su postgres -c "createdb -h /tmp -p 5433 $DB"
export TESTE_DB="postgres://postgres@127.0.0.1:5433/$DB"
export POSTGRES_URL="$TESTE_DB" FORNUM_SECRET_KEY=chave-de-teste
export SUPABASE_URL=http://127.0.0.1:3997 SUPABASE_ANON_KEY=chave-de-teste
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
# só para a tela e a contagem de público das Campanhas; nada é enviado
export META_APP_ID=123456 META_APP_SECRET=segredo-de-teste WHATSAPP_ES_CONFIG_ID=config-de-teste WHATSAPP_VERIFY_TOKEN=verifica-teste
export WHATSAPP_GRAPH_BASE=http://127.0.0.1:3997
python3 scripts/clientes-teste/supabase_falso.py & AUTH=$!
setsid node node_modules/next/dist/bin/next start -p 3100 > /tmp/fornum-imp-3100.log 2>&1 & APP=$!
trap 'kill $AUTH 2>/dev/null; kill -- -$APP 2>/dev/null; sleep 1; su postgres -c "dropdb -h /tmp -p 5433 --force $DB"' EXIT
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3100/privacidade && break; sleep 0.5; done
python3 scripts/clientes-teste/teste.py
