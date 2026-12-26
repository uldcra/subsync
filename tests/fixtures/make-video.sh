#!/usr/bin/env bash
# Genera el vídeo de prueba: 1080p30, 60 s, dos audios y tres subtítulos internos.
#   Audio 1: inglés, tono grave (440 Hz). Audio 2: español, tono agudo (880 Hz).
#   Subtítulos: español e inglés de texto, y uno de imagen (PGS).
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/generated"
mkdir -p "$OUT"

node "$DIR/make-pgs.mjs" "$OUT/imagen.sup"

ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=60" \
  -f lavfi -i "sine=frequency=440:duration=60" \
  -f lavfi -i "sine=frequency=880:duration=60" \
  -i "$DIR/es.srt" -i "$DIR/en.srt" -i "$OUT/imagen.sup" \
  -map 0:v -map 1:a -map 2:a -map 3 -map 4 -map 5 \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -g 60 \
  -c:a aac -b:a 96k -c:s copy \
  -metadata:s:a:0 language=eng -metadata:s:a:1 language=spa \
  -metadata:s:s:0 language=spa -metadata:s:s:1 language=eng -metadata:s:s:2 language=fre \
  "$OUT/prueba.mkv"

echo "$OUT/prueba.mkv"
