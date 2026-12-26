#!/usr/bin/env bash
# Compila libmpv LGPL para Linux x64 en un contenedor (podman o docker, sin root).
# Uso: scripts/libmpv/build.sh   ->  vendor/libmpv/linux-x64/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENGINE="$(command -v podman || command -v docker)"
OUT="$ROOT/vendor/libmpv/linux-x64"
CACHE="${SUBSYNC_BUILD_CACHE:-$ROOT/vendor/.cache/libmpv-linux}"
mkdir -p "$OUT" "$CACHE"

"$ENGINE" build -t subsync-libmpv-build -f "$ROOT/scripts/libmpv/Containerfile" "$ROOT/scripts/libmpv"
"$ENGINE" run --rm \
  -v "$CACHE:/work:Z" \
  -v "$OUT:/out:Z" \
  -v "$ROOT/scripts/libmpv:/scripts:ro,Z" \
  subsync-libmpv-build bash /scripts/build-inside.sh
