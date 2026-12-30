#!/usr/bin/env bash
# Gera os ícones do app (a partir de fornum-app.svg) e os selos. Precisa do ImageMagick
# e das dependências da raiz (npm install). Os arquivos gerados ficam no git.
set -euo pipefail
cd "$(dirname "$0")"
(cd ../.. && node scripts/icones.mjs)
# selos de mensagens não lidas (ícone sobreposto na barra de tarefas do Windows)
for n in 1 2 3 4 5 6 7 8 9 mais; do
  t=$n; [ "$n" = mais ] && t="9+"
  convert -size 64x64 xc:none -fill '#c62828' -draw "circle 31.5,31.5 31.5,1" \
    -fill white -font DejaVu-Sans-Bold -pointsize 38 -gravity center -annotate +0+1 "$t" "badge-$n.png"
done
