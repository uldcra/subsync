#!/usr/bin/env bash
# Falla si FFmpeg se ha compilado con algún archivo GPL. `--disable-gpl` no basta: hay archivos con
# cabecera GPL que FFmpeg no trata como tales. Mira las fuentes de cada objeto y sus cabeceras.
# Uso: check-ffmpeg-gpl.sh <carpeta de FFmpeg ya compilado>. Compatible con bash 3.2.
set -euo pipefail
cd "$1"

files="$(
  {
    find . -name '*.o' | sed 's/\.o$//' | while IFS= read -r base; do
      for ext in c m asm S; do
        [ ! -f "$base.$ext" ] || echo "$base.$ext"
      done
    done
    # Los .d que escribe el compilador nombran las cabeceras de cada objeto.
    find . -name '*.d' -exec cat {} + | tr -d '\r' | tr -s ' \\' '\n\n' |
      grep -E '\.(c|h|m|asm|S|inc)$' | grep -vE '^(/|[A-Za-z]:)' || true
  } | sed 's|^\./||' | sort -u
)"
count="$(printf '%s\n' "$files" | grep -c .)" || true
[ "$count" -gt 500 ] || {
  echo "ERROR: solo se han encontrado $count fuentes de FFmpeg: la comprobación no es válida" >&2
  exit 1
}

# La LGPL dice «GNU Lesser General Public License», así que no coincide.
gpl="$(printf '%s\n' "$files" | while IFS= read -r file; do
  [ ! -f "$file" ] || grep -l 'GNU General Public License' "$file" || true
done)"
if [ -n "$gpl" ]; then
  echo "ERROR: FFmpeg se ha compilado con archivos GPL:" >&2
  printf '%s\n' "$gpl" >&2
  exit 1
fi
echo "FFmpeg: $count fuentes revisadas, ninguna GPL"
