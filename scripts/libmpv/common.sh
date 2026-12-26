# shellcheck shell=bash disable=SC2034
# Lo que comparten build-windows.sh y build-macos.sh. Linux no lo usa.
# Compatible con bash 3.2, que es el que trae macOS.
# Antes de leerlo hay que leer versions.sh.

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

# Las mismas exclusiones que en Linux; cada sistema añade su aceleración y sus hilos.
# Los filtros codecview y perlin usan archivos GPL que --disable-gpl no quita.
FFMPEG_COMMON_FLAGS=(
  --enable-shared --disable-static
  --disable-gpl --disable-nonfree --disable-filter=codecview,perlin
  --disable-programs --disable-doc --disable-network --disable-avdevice
  --disable-encoders --disable-muxers --disable-autodetect
  --enable-zlib --enable-libdav1d
)

# Solo OpenGL. Lo que meson activaría solo, si está instalado, se apaga a propósito.
PLACEBO_COMMON_FLAGS=(
  --libdir=lib --buildtype=release
  -Dvulkan=disabled -Dopengl=enabled -Dd3d11=disabled -Dshaderc=disabled -Dglslang=disabled
  -Dlcms=disabled -Ddemos=false -Dtests=false
  -Dunwind=disabled -Dlibdovi=disabled -Dxxhash=disabled
)

# mpv como biblioteca: gpl=false deja fuera el código GPL.
MPV_COMMON_FLAGS=(
  --libdir=lib --buildtype=release --auto-features=disabled
  -Dgpl=false -Dlibmpv=true -Dcplayer=false
  -Dgl=enabled -Dplain-gl=enabled
)

# Descarga las fuentes en la carpeta actual. La versión va en el nombre de cada carpeta.
fetch_sources() {
  if [ ! -d "ffmpeg-$FFMPEG_VERSION" ]; then
    curl -fL --retry 3 -o ffmpeg.tar.xz "https://ffmpeg.org/releases/ffmpeg-$FFMPEG_VERSION.tar.xz"
    tar xf ffmpeg.tar.xz
    rm ffmpeg.tar.xz
  fi
  if [ ! -d "libplacebo-$LIBPLACEBO_TAG" ]; then
    git clone --depth 1 --branch "$LIBPLACEBO_TAG" --recurse-submodules --shallow-submodules \
      https://github.com/haasn/libplacebo.git "libplacebo-$LIBPLACEBO_TAG"
  fi
  if [ ! -d "mpv-$MPV_TAG" ]; then
    git clone --depth 1 --branch "$MPV_TAG" https://github.com/mpv-player/mpv.git "mpv-$MPV_TAG"
  fi
}

# Textos de licencia de lo que compilamos. $1 = carpeta de licencias.
copy_own_licenses() {
  cp "ffmpeg-$FFMPEG_VERSION/COPYING.LGPLv2.1" "$1/ffmpeg-LGPL-2.1.txt"
  cp "libplacebo-$LIBPLACEBO_TAG/LICENSE" "$1/libplacebo-LGPL-2.1.txt"
  cp "mpv-$MPV_TAG/LICENSE.LGPL" "$1/mpv-LGPL-2.1.txt"
  cp "mpv-$MPV_TAG/Copyright" "$1/mpv-Copyright.txt"
}

# Manifiesto con el mismo formato que Linux. Falla si algo no es LGPL.
# $1 = carpeta de salida; $2 = archivo con las líneas «biblioteca versión» de terceros.
write_manifest() {
  local license configure gpl
  # `tr`: en Windows, meson escribe config.h con finales CRLF.
  license="$(tr -d '\r' <"ffmpeg-$FFMPEG_VERSION/config.h" |
    grep -E '^#define FFMPEG_LICENSE' | cut -d'"' -f2)"
  configure="$(tr -d '\r' <"ffmpeg-$FFMPEG_VERSION/config.h" |
    grep -E '^#define FFMPEG_CONFIGURATION' | cut -d'"' -f2)"
  gpl="$(tr -d '\r' <"mpv-$MPV_TAG/build/config.h" |
    grep -E '^#define HAVE_GPL ' | awk '{print $3}')"
  {
    echo "ffmpeg $FFMPEG_VERSION"
    echo "libplacebo $LIBPLACEBO_TAG $(git -C "libplacebo-$LIBPLACEBO_TAG" rev-parse HEAD)"
    echo "mpv $MPV_TAG $(git -C "mpv-$MPV_TAG" rev-parse HEAD)"
    sort -u "$2"
    echo "ffmpeg-license: $license"
    echo "ffmpeg-configure: $configure"
    echo "mpv-gpl: $gpl"
  } >"$1/MANIFEST.txt"

  [ "$gpl" = 0 ] || fail "mpv se ha compilado con GPL (mpv-gpl: $gpl)"
  case "$license" in
    'LGPL version 2.1'*) ;;
    *) fail "La licencia de FFmpeg no es LGPL 2.1: $license" ;;
  esac
}
