#!/usr/bin/env bash
# Compila libmpv LGPL para Windows x64 en la consola CLANG64 de MSYS2.
# CLANG64 (y no UCRT64): con Clang y libc++ no se arrastran libgcc ni libstdc++, que son GPLv3
# con excepción. Uso: bash scripts/libmpv/build-windows.sh  ->  vendor/libmpv/win32-x64/
#
# Paquetes de MSYS2 (pacman -S --needed):
#   make diffutils git curl tar xz
#   mingw-w64-clang-x86_64-{clang,lld,llvm-tools,pkgconf,meson,ninja,nasm,libass,dav1d,zlib,angleproject}
# De angleproject solo se usan las cabeceras; sus DLL no se distribuyen.
set -euo pipefail

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPTS/../.." && pwd)"
# shellcheck source=versions.sh
source "$SCRIPTS/versions.sh"
# shellcheck source=common.sh
source "$SCRIPTS/common.sh"

[ "${MSYSTEM:-}" = CLANG64 ] || fail "Hay que ejecutarlo en la consola CLANG64 de MSYS2"
for tool in clang make meson ninja nasm pkg-config llvm-readobj llvm-strip windres python git curl; do
  command -v "$tool" >/dev/null || fail "Falta $tool (ver los paquetes al principio del script)"
done

OUT="$ROOT/vendor/libmpv/win32-x64"
CACHE="$(cygpath -u "${SUBSYNC_BUILD_CACHE:-$ROOT/vendor/.cache/libmpv-windows}")"
mkdir -p "$CACHE/src" "$CACHE/prefix"
# Con letra de unidad (D:/…): la leen tanto las herramientas de MSYS2 como Clang y meson.
PREFIX="$(cygpath -m "$CACHE/prefix")"
PREFIX_BIN="$CACHE/prefix/bin"
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
JOBS="$(nproc)"
cd "$CACHE/src"
fetch_sources

# --- FFmpeg: LGPL 2.1 y sin red, con decodificación D3D11VA y DXVA2.
# Las marcas .done evitan recompilar si se repite la compilación.
[ -f "$CACHE/prefix/ffmpeg-$FFMPEG_VERSION.done" ] || (
  cd "ffmpeg-$FFMPEG_VERSION"
  ./configure --prefix="$PREFIX" "${FFMPEG_COMMON_FLAGS[@]}" \
    --arch=x86_64 --target-os=mingw32 \
    --cc=clang --cxx=clang++ --ar=llvm-ar --ranlib=llvm-ranlib \
    --enable-w32threads --enable-d3d11va --enable-dxva2
  make -j"$JOBS"
  make install
  touch "$CACHE/prefix/ffmpeg-$FFMPEG_VERSION.done"
)
bash "$SCRIPTS/check-ffmpeg-gpl.sh" "ffmpeg-$FFMPEG_VERSION"

# --- libplacebo (LGPL 2.1): solo OpenGL, que es lo que usa el motor.
[ -f "$CACHE/prefix/libplacebo-$LIBPLACEBO_TAG.done" ] || (
  cd "libplacebo-$LIBPLACEBO_TAG"
  rm -rf build
  meson setup build --prefix="$PREFIX" "${PLACEBO_COMMON_FLAGS[@]}"
  ninja -C build install
  touch "$CACHE/prefix/libplacebo-$LIBPLACEBO_TAG.done"
)

# --- mpv. OpenGL para la render API (el módulo pone ANGLE o WGL) y audio WASAPI.
# egl-angle no es opcional aquí: en mpv 0.42.0, d3d-hwaccel usa funciones de d3d11_helpers.c,
# que solo se compila con d3d11 (pide shaderc y spirv-cross) o con egl-angle-win32. Solo necesita
# las cabeceras: las DLL de ANGLE se buscan al ejecutar y, si no están, no pasa nada.
(
  cd "mpv-$MPV_TAG"
  rm -rf build
  meson setup build --prefix="$PREFIX" "${MPV_COMMON_FLAGS[@]}" \
    -Dwin32-threads=enabled -Dwasapi=enabled \
    -Dd3d-hwaccel=enabled -Dd3d9-hwaccel=enabled \
    -Dgl-win32=enabled -Degl-angle=enabled -Degl-angle-win32=enabled
  ninja -C build install
)

# --- Recoger libmpv-2.dll y todas las DLL que necesita y no son de Windows.
STAGE="$CACHE/out"
rm -rf "$STAGE"
mkdir -p "$STAGE/licenses"
THIRD="$CACHE/terceros.txt"
: >"$THIRD"
SYSTEM32="$(cygpath -u "$(cygpath -S)")"

# Las DLL que un archivo importa, también las de carga diferida.
imports() {
  llvm-readobj --coff-imports "$1" | tr -d '\r' | sed -n 's/^ *Name: //p'
}

# Componentes de Windows. Si aparece otro del sistema, hay que añadirlo aquí.
is_system() {
  case "${1,,}" in
    api-ms-win-*.dll | ext-ms-*.dll) return 0 ;;
    kernel32.dll | user32.dll | gdi32.dll | advapi32.dll | shell32.dll | ole32.dll | oleaut32.dll | \
      shlwapi.dll | ws2_32.dll | rpcrt4.dll | usp10.dll | dwrite.dll | bcrypt.dll | ncrypt.dll | \
      secur32.dll | ntdll.dll | msvcrt.dll | ucrtbase.dll | avrt.dll | dwmapi.dll | imm32.dll | \
      uxtheme.dll | version.dll | winmm.dll | opengl32.dll | d3d9.dll | d3d11.dll | dxgi.dll | \
      dxva2.dll | d3dcompiler_47.dll | setupapi.dll | shcore.dll | psapi.dll | comdlg32.dll | \
      comctl32.dll | crypt32.dll | userenv.dll | cfgmgr32.dll | powrprof.dll | propsys.dll | \
      iphlpapi.dll)
      return 0
      ;;
  esac
  return 1
}

# Bibliotecas de terceros revisadas, todas sin obligación GPL. Una nueva detiene la compilación.
# freetype se usa con la licencia FTL, graphite2 con la LGPL, y de gettext solo libintl (LGPL).
is_reviewed() {
  case "${1,,}" in
    libass-*.dll | libdav1d-*.dll | libfreetype-*.dll | libfribidi-*.dll | libharfbuzz-0.dll | \
      libunibreak-*.dll | libfontconfig-*.dll | libexpat-*.dll | libiconv-*.dll | libcharset-*.dll | \
      libintl-*.dll | libglib-2.0-*.dll | libpcre2-8-*.dll | libgraphite2.dll | libpng16-*.dll | \
      zlib1.dll | libbz2-*.dll | libbrotlicommon.dll | libbrotlidec.dll | libffi-*.dll | \
      libc++.dll | libunwind.dll | libwinpthread-*.dll)
      return 0
      ;;
  esac
  return 1
}

# Versión y textos de licencia del paquete de MSYS2 al que pertenece una DLL.
add_package() {
  local pkg short version file rel found=0
  pkg="$(pacman -Qqo "$1")"
  short="${pkg#mingw-w64-clang-x86_64-}"
  version="$(pacman -Q "$pkg" | awk '{print $2}')"
  echo "$short $version" >>"$THIRD"
  while IFS= read -r file; do
    rel="${file#*/share/licenses/*/}"
    # Fuera los textos GPL de lo que no se distribuye: programas, libasprintf y la otra
    # licencia posible de FreeType.
    case "$short/$rel" in
      gettext-runtime/intl/*) ;;
      gettext-runtime/* | libiconv/COPYING | freetype/GPLv2.TXT) continue ;;
    esac
    cp "$file" "$STAGE/licenses/$short-${rel//\//-}.txt"
    found=1
  done < <(pacman -Qlq "$pkg" | grep '/share/licenses/' | grep -v '/$' || true)
  # El paquete de libass no trae su licencia: se toma de la misma versión publicada.
  if [ "$found" = 0 ] && [ "$short" = libass ]; then
    curl -fL --retry 3 -o "$STAGE/licenses/libass.txt" \
      "https://raw.githubusercontent.com/libass/libass/${version%-*}/COPYING"
    found=1
  fi
  [ "$found" = 1 ] || fail "El paquete $pkg no trae texto de licencia"
}

queue=(libmpv-2.dll)
seen=" libmpv-2.dll "
i=0
while [ "$i" -lt "${#queue[@]}" ]; do
  name="${queue[$i]}"
  i=$((i + 1))
  if [ -f "$PREFIX_BIN/$name" ]; then
    # Compilada aquí: libmpv, FFmpeg o libplacebo.
    cp "$PREFIX_BIN/$name" "$STAGE/$name"
    llvm-strip --strip-unneeded "$STAGE/$name"
  elif [ -f "$MINGW_PREFIX/bin/$name" ]; then
    is_reviewed "$name" || fail "$name es una dependencia nueva: revisar su licencia antes de añadirla"
    cp "$MINGW_PREFIX/bin/$name" "$STAGE/$name"
    add_package "$MINGW_PREFIX/bin/$name"
  else
    fail "No se encuentra la DLL $name"
  fi
  # En una variable: así, si llvm-readobj falla, el script se detiene.
  list="$(imports "$STAGE/$name")"
  while IFS= read -r dep; do
    [ -n "$dep" ] || continue
    is_system "$dep" && continue
    case "$seen" in
      *" ${dep,,} "*) continue ;;
    esac
    if [ ! -f "$PREFIX_BIN/$dep" ] && [ ! -f "$MINGW_PREFIX/bin/$dep" ]; then
      [ -f "$SYSTEM32/$dep" ] &&
        fail "$name usa $dep, que está en System32 pero no en la lista de componentes de Windows"
      fail "$name usa $dep, que no se encuentra"
    fi
    seen="$seen${dep,,} "
    queue+=("$dep")
  done <<<"$list"
done

# Comprobación final: nada de lo que se importa se queda fuera de la carpeta.
for file in "$STAGE"/*.dll; do
  list="$(imports "$file")"
  [ -n "$list" ] || fail "No se han podido leer las dependencias de $(basename "$file")"
  while IFS= read -r dep; do
    [ -z "$dep" ] || is_system "$dep" || [ -f "$STAGE/$dep" ] ||
      fail "Dependencia sin resolver: $(basename "$file") -> $dep"
  done <<<"$list"
done
# Carga real buscando solo en su carpeta y en System32 (0x100 | 0x800).
python -I -c 'import ctypes, sys
lib = ctypes.CDLL(sys.argv[1], winmode=0x900)
lib.mpv_client_api_version.restype = ctypes.c_ulong
print("libmpv carga; API", hex(lib.mpv_client_api_version()))' "$(cygpath -w "$STAGE/libmpv-2.dll")"

copy_own_licenses "$STAGE/licenses"
write_manifest "$STAGE" "$THIRD"

# Solo se sustituye la salida cuando todo ha ido bien.
rm -rf "$OUT"
mkdir -p "$(dirname "$OUT")"
mv "$STAGE" "$OUT"
cat "$OUT/MANIFEST.txt"
