#!/usr/bin/env bash
# Gera os ícones a partir do símbolo (precisa do ImageMagick). Os arquivos gerados ficam no git.
set -euo pipefail
cd "$(dirname "$0")"
convert -size 512x512 xc:none -fill white -draw "roundrectangle 0,0 511,511 96,96" \
  \( fornum-simbolo-500.png -trim +repage -resize 400x400 \) -gravity center -composite icon.png
convert icon.png -define icon:auto-resize=256,128,64,48,32,24,16 icon.ico
# selos de mensagens não lidas (ícone sobreposto na barra de tarefas do Windows)
for n in 1 2 3 4 5 6 7 8 9 mais; do
  t=$n; [ "$n" = mais ] && t="9+"
  convert -size 64x64 xc:none -fill '#c62828' -draw "circle 31.5,31.5 31.5,1" \
    -fill white -font DejaVu-Sans-Bold -pointsize 38 -gravity center -annotate +0+1 "$t" "badge-$n.png"
done
