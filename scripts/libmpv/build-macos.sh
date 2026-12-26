#!/usr/bin/env bash
# Compila libmpv LGPL para macOS, para la arquitectura del equipo.
# Uso: bash scripts/libmpv/build-macos.sh  ->  vendor/libmpv/darwin-<arm64|x64>/
#
# Requisitos: Xcode Command Line Tools y Homebrew:
#   brew install meson ninja pkgconf nasm libass dav1d
#
# OJO, macOS mínimo: las bibliotecas de Homebrew se compilan para el macOS del equipo, así que el
# resultado no funciona en versiones anteriores. La mínima queda en MANIFEST.txt («macos-min»).
#
# Compatible con bash 3.2, que es el que trae macOS.
set -euo pipefail

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPTS/../.." && pwd)"
# shellcheck source=versions.sh
source "$SCRIPTS/versions.sh"
# shellcheck source=common.sh
source "$SCRIPTS/common.sh"

[ "$(uname -s)" = Darwin ] || fail "Este script solo funciona en macOS"
# La carpeta usa el nombre de `process.arch` de Node.
case "$(uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) fail "Arquitectura no admitida: $(uname -m)" ;;
esac
if command -v node >/dev/null; then
  [ "$(node -p process.arch)" = "$ARCH" ] || fail "Node es $(node -p process.arch) y el equipo $ARCH"
fi
for tool in brew clang meson ninja pkg-config python3 git curl otool install_name_tool codesign; do
  command -v "$tool" >/dev/null || fail "Falta $tool (ver los requisitos al principio del script)"
done
[ "$ARCH" = arm64 ] || command -v nasm >/dev/null || fail "Falta nasm"

BREW="$(cd "$(brew --prefix)" && pwd -P)"
OUT="$ROOT/vendor/libmpv/darwin-$ARCH"
CACHE="${SUBSYNC_BUILD_CACHE:-$ROOT/vendor/.cache/libmpv-darwin-$ARCH}"
mkdir -p "$CACHE/src" "$CACHE/prefix"
CACHE="$(cd "$CACHE" && pwd -P)"
PREFIX="$CACHE/prefix"
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig:$BREW/lib/pkgconfig"
# La misma mínima que las bibliotecas de Homebrew: la del sistema que compila.
export MACOSX_DEPLOYMENT_TARGET="${MACOSX_DEPLOYMENT_TARGET:-$(sw_vers -productVersion | cut -d. -f1).0}"
JOBS="$(sysctl -n hw.ncpu)"
cd "$CACHE/src"
fetch_sources

# --- FFmpeg: LGPL 2.1 y sin red, con decodificación VideoToolbox (necesita pthreads).
[ -f "$PREFIX/ffmpeg-$FFMPEG_VERSION.done" ] || (
  cd "ffmpeg-$FFMPEG_VERSION"
  ./configure --prefix="$PREFIX" "${FFMPEG_COMMON_FLAGS[@]}" \
    --cc=clang --enable-pthreads --enable-videotoolbox
  make -j"$JOBS"
  make install
  touch "$PREFIX/ffmpeg-$FFMPEG_VERSION.done"
)
bash "$SCRIPTS/check-ffmpeg-gpl.sh" "ffmpeg-$FFMPEG_VERSION"

# --- libplacebo (LGPL 2.1): solo OpenGL, que es lo que usa el motor.
[ -f "$PREFIX/libplacebo-$LIBPLACEBO_TAG.done" ] || (
  cd "libplacebo-$LIBPLACEBO_TAG"
  rm -rf build
  meson setup build --prefix="$PREFIX" "${PLACEBO_COMMON_FLAGS[@]}"
  ninja -C build install
  touch "$PREFIX/libplacebo-$LIBPLACEBO_TAG.done"
)

# --- mpv. OpenGL para la render API (el módulo usa CGL e IOSurface) y audio CoreAudio.
# No se activa Cocoa: en mpv 0.42.0 obliga a compilar Swift, que sin Vulkan no compila. Por eso no
# hay interoperación VideoToolbox-OpenGL y se usa «videotoolbox-copy», que `hwdec=auto-safe` admite.
(
  cd "mpv-$MPV_TAG"
  # Sin Cocoa, mpv no compila osdep/utils-mac.c, que CoreAudio necesita.
  python3 -I - <<'PY'
path = 'meson.build'
source = open(path).read()
anchor = "'audio/out/ao_coreaudio_utils.c')"
patched = "'audio/out/ao_coreaudio_utils.c', 'osdep/utils-mac.c')"
if patched not in source:
    if source.count(anchor) != 1:
        raise SystemExit('mpv ha cambiado: hay que revisar el parche de build-macos.sh')
    open(path, 'w').write(source.replace(anchor, patched))
PY
  rm -rf build
  # b_lundef=true: un símbolo sin definir debe fallar aquí y no al cargar la biblioteca.
  meson setup build --prefix="$PREFIX" "${MPV_COMMON_FLAGS[@]}" -Dcoreaudio=enabled -Db_lundef=true
  ninja -C build install
)

# --- Recoger libmpv y todas las dylib que no son del sistema, y hacerlas relativas.
STAGE="$CACHE/out"
rm -rf "$STAGE"
mkdir -p "$STAGE/licenses"
THIRD="$CACHE/terceros.txt"
: >"$THIRD"

realpath_of() {
  python3 -I -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$1"
}

# Identificador propio de una dylib.
own_id() {
  otool -D "$1" | tail -n +2
}

# Dylibs de las que depende (sin su propio identificador).
deps() {
  local id
  id="$(own_id "$1")"
  otool -L "$1" | tail -n +2 | awk '{print $1}' | while IFS= read -r ref; do
    [ "$ref" = "$id" ] || echo "$ref"
  done
}

rpaths() {
  otool -l "$1" | awk '/cmd LC_RPATH/ { r = 1; next } r && $1 == "path" { print $2; r = 0 }'
}

# Ruta real de la referencia $1, que hace el archivo $2.
resolve_dep() {
  local ref="$1" loader path="" rpath
  loader="$(dirname "$2")"
  case "$ref" in
    @loader_path/*) path="$loader/${ref#@loader_path/}" ;;
    @rpath/*)
      while IFS= read -r rpath; do
        rpath="${rpath/#@loader_path/$loader}"
        if [ -n "$rpath" ] && [ -f "$rpath/${ref#@rpath/}" ]; then
          path="$rpath/${ref#@rpath/}"
          break
        fi
      done < <(rpaths "$2")
      [ -n "$path" ] || path="$PREFIX/lib/${ref#@rpath/}"
      ;;
    /*) path="$ref" ;;
    *) fail "Referencia no admitida en $2: $ref" ;;
  esac
  [ -f "$path" ] || fail "No se encuentra $ref, que usa $2"
  realpath_of "$path"
}

# Versión y textos de licencia de una biblioteca de Homebrew. $1 = ruta real, $2 = nombre.
# Solo las revisadas, sin obligación GPL: una nueva detiene la compilación.
add_formula() {
  local rest formula version keg file found=0
  rest="${1#"$BREW"/Cellar/}"
  formula="${rest%%/*}"
  rest="${rest#*/}"
  version="${rest%%/*}"
  keg="$BREW/Cellar/$formula/$version"
  case "$formula" in
    libass | dav1d | freetype | fribidi | harfbuzz | libunibreak | graphite2 | glib | pcre2 | libpng | brotli) ;;
    gettext)
      # El resto de gettext es GPL: solo vale libintl.
      case "$2" in
        libintl.*) ;;
        *) fail "$2 es GPL y no se puede distribuir" ;;
      esac
      ;;
    *) fail "$2 ($formula) es una dependencia nueva: revisar su licencia antes de añadirla" ;;
  esac
  echo "$formula $version" >>"$THIRD"

  # El COPYING de gettext es la GPL de sus programas; libintl es LGPL 2.1.
  if [ "$formula" != gettext ]; then
    while IFS= read -r file; do
      cp "$file" "$STAGE/licenses/$formula-$(basename "$file" .txt).txt"
      found=1
    done < <(find "$keg" -maxdepth 1 -type f \( -iname 'LICEN*' -o -iname 'COPYING*' -o -iname 'LGPL*' \))
  fi
  case "$formula" in
    gettext | glib)
      if [ "$found" = 0 ]; then
        cp "$CACHE/src/mpv-$MPV_TAG/LICENSE.LGPL" "$STAGE/licenses/$formula-LGPL-2.1.txt"
        found=1
      fi
      ;;
    freetype)
      # LICENSE.TXT solo remite a la FTL, que Homebrew no incluye.
      version="${version%%_*}"
      curl -fL --retry 3 -o "$STAGE/licenses/freetype-FTL.txt" \
        "https://raw.githubusercontent.com/freetype/freetype/VER-${version//./-}/docs/FTL.TXT"
      ;;
  esac
  [ "$found" = 1 ] || fail "Falta el texto de licencia de $formula"
}

src_queue=("$PREFIX/lib/libmpv.2.dylib")
name_queue=(libmpv.2.dylib)
i=0
while [ "$i" -lt "${#src_queue[@]}" ]; do
  src="$(realpath_of "${src_queue[$i]}")"
  name="${name_queue[$i]}"
  i=$((i + 1))
  dest="$STAGE/$name"
  cp "$src" "$dest"
  chmod u+w "$dest"
  case "$src" in
    "$PREFIX"/*) ;; # Compilada aquí: libmpv, FFmpeg o libplacebo.
    "$BREW"/Cellar/*) add_formula "$src" "$name" ;;
    *) fail "Biblioteca de origen desconocido: $src" ;;
  esac

  # En una variable: así, si otool falla, el script se detiene.
  list="$(deps "$src")"
  install_name_tool -id "@loader_path/$name" "$dest"
  while IFS= read -r ref; do
    case "$ref" in
      '' | /usr/lib/* | /System/*) continue ;;
    esac
    dep_src="$(resolve_dep "$ref" "$src")"
    dep_name="$(basename "$ref")"
    install_name_tool -change "$ref" "@loader_path/$dep_name" "$dest"
    known=0
    j=0
    while [ "$j" -lt "${#name_queue[@]}" ]; do
      if [ "${name_queue[$j]}" = "$dep_name" ]; then
        [ "$(realpath_of "${src_queue[$j]}")" = "$dep_src" ] ||
          fail "Dos bibliotecas distintas se llaman $dep_name"
        known=1
      fi
      j=$((j + 1))
    done
    if [ "$known" = 0 ]; then
      src_queue+=("$dep_src")
      name_queue+=("$dep_name")
    fi
  done <<<"$list"

  # Ya no hacen falta rutas de búsqueda, y algunas apuntan al equipo que compila.
  while IFS= read -r rpath; do
    [ -z "$rpath" ] || install_name_tool -delete_rpath "$rpath" "$dest"
  done < <(rpaths "$dest")
done

# Tocar las bibliotecas invalida su firma, y en arm64 sin firma no se cargan.
for file in "$STAGE"/*.dylib; do
  strip -x "$file"
  codesign --force --sign - "$file"
done

# Comprobación final: solo referencias del sistema o a la propia carpeta.
macos_min=0.0
for file in "$STAGE"/*.dylib; do
  codesign --verify --strict "$file"
  list="$(deps "$file" && own_id "$file")"
  while IFS= read -r ref; do
    case "$ref" in
      /usr/lib/* | /System/*) ;;
      @loader_path/*)
        [ -f "$STAGE/${ref#@loader_path/}" ] || fail "Falta en la carpeta: $ref ($(basename "$file"))"
        ;;
      *) fail "Referencia no admitida en $(basename "$file"): $ref" ;;
    esac
  done <<<"$list"
  [ -z "$(rpaths "$file")" ] || fail "Quedan rutas de búsqueda en $(basename "$file")"
  if otool -l "$file" | grep -E " (name|path) .*(/opt/homebrew|/usr/local|$PREFIX|@@HOMEBREW)"; then
    fail "$(basename "$file") apunta al equipo que compila"
  fi
  # Sin `exit` en awk: con pipefail, cortar la tubería haría fallar el script.
  min="$(otool -l "$file" |
    awk '/LC_BUILD_VERSION/ { b = 1 } b && $1 == "minos" && !v { v = $2 } END { print v }')"
  if [ -n "$min" ]; then
    macos_min="$(printf '%s\n%s\n' "$macos_min" "$min" | sort -t. -k1,1n -k2,2n | tail -n 1)"
  fi
done
python3 -I -c 'import ctypes, sys
lib = ctypes.CDLL(sys.argv[1])
lib.mpv_client_api_version.restype = ctypes.c_ulong
print("libmpv carga; API", hex(lib.mpv_client_api_version()))' "$STAGE/libmpv.2.dylib"

copy_own_licenses "$STAGE/licenses"
write_manifest "$STAGE" "$THIRD"
{
  echo "mpv-patch: meson.build compila osdep/utils-mac.c junto a CoreAudio (scripts/libmpv/build-macos.sh)"
  echo "macos-min: $macos_min"
} >>"$STAGE/MANIFEST.txt"

# Solo se sustituye la salida cuando todo ha ido bien.
rm -rf "$OUT"
mkdir -p "$(dirname "$OUT")"
mv "$STAGE" "$OUT"
cat "$OUT/MANIFEST.txt"
