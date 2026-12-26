#!/usr/bin/env bash
# Se ejecuta DENTRO del contenedor. Compila FFmpeg, libplacebo y libmpv sin partes GPL.
# Salida: /out (bibliotecas a distribuir y manifiesto de licencias).
set -euo pipefail

# shellcheck source=versions.sh
source "$(dirname "$0")/versions.sh"

PREFIX=/work/prefix
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
export LD_LIBRARY_PATH="$PREFIX/lib"
JOBS="$(nproc)"
mkdir -p /work/src "$PREFIX"
cd /work/src

if [ ! -d "ffmpeg-$FFMPEG_VERSION" ]; then
  curl -fL -o ffmpeg.tar.xz "https://ffmpeg.org/releases/ffmpeg-$FFMPEG_VERSION.tar.xz"
  tar xf ffmpeg.tar.xz
  rm ffmpeg.tar.xz
fi
if [ ! -d libplacebo ]; then
  git clone --depth 1 --branch "$LIBPLACEBO_TAG" --recurse-submodules --shallow-submodules \
    https://github.com/haasn/libplacebo.git
fi
if [ ! -d mpv ]; then
  git clone --depth 1 --branch "$MPV_TAG" https://github.com/mpv-player/mpv.git
fi

# --- FFmpeg: LGPL 2.1 (sin --enable-gpl, --enable-version3 ni --enable-nonfree) y sin red.
# Los filtros codecview y perlin usan archivos GPL que --disable-gpl no quita.
FFMPEG_FLAGS=(
  --enable-shared --disable-static
  --disable-gpl --disable-nonfree --disable-filter=codecview,perlin
  --disable-programs --disable-doc --disable-network --disable-avdevice
  --disable-encoders --disable-muxers --disable-autodetect
  --enable-zlib --enable-libdav1d --enable-vaapi --enable-libdrm
  --enable-ffnvcodec --enable-nvdec --enable-cuvid
)
# Las marcas .done evitan recompilar si se repite la compilación. La de FFmpeg depende también de
# sus opciones: si cambian, se recompila desde cero.
FFMPEG_DONE="$PREFIX/ffmpeg-$FFMPEG_VERSION-$(sha256sum <<<"${FFMPEG_FLAGS[*]}" | cut -c1-12).done"
[ -f "$FFMPEG_DONE" ] || (
  cd "ffmpeg-$FFMPEG_VERSION"
  [ ! -f ffbuild/config.mak ] || make distclean
  ./configure --prefix="$PREFIX" "${FFMPEG_FLAGS[@]}"
  make -j"$JOBS"
  make install
  touch "$FFMPEG_DONE"
)
bash "$(dirname "$0")/check-ffmpeg-gpl.sh" "ffmpeg-$FFMPEG_VERSION"

# --- libplacebo (LGPL 2.1): solo OpenGL, que es lo que usa el motor.
[ -f "$PREFIX/libplacebo-$LIBPLACEBO_TAG.done" ] || (
  cd libplacebo
  rm -rf build
  meson setup build --prefix="$PREFIX" --libdir=lib --buildtype=release \
    -Dvulkan=disabled -Dopengl=enabled -Dshaderc=disabled -Dglslang=disabled \
    -Dlcms=disabled -Ddemos=false -Dtests=false
  ninja -C build install
  touch "$PREFIX/libplacebo-$LIBPLACEBO_TAG.done"
)

# --- mpv como biblioteca: gpl=false deja fuera el código GPL.
(
  cd mpv
  rm -rf build
  meson setup build --prefix="$PREFIX" --libdir=lib --buildtype=release \
    --auto-features=disabled \
    -Dgpl=false -Dlibmpv=true -Dcplayer=false \
    -Dgl=enabled -Dplain-gl=enabled -Degl=enabled -Ddrm=enabled -Dgbm=enabled \
    -Dvaapi=enabled -Dvaapi-drm=enabled \
    -Dcuda-hwaccel=enabled -Dcuda-interop=enabled \
    -Dpipewire=enabled -Dpulse=enabled -Dalsa=enabled
  ninja -C build install
)

# --- Recoger lo que se distribuye. Lo demás (libva, libdrm, PipeWire…) lo pone el sistema.
rm -rf /out/*
copy_lib() {
  local real
  real="$(readlink -f "$1")"
  local soname
  soname="$(patchelf --print-soname "$real")"
  cp "$real" "/out/${soname:-$(basename "$real")}"
}
for lib in libmpv libavcodec libavfilter libavformat libavutil libswresample libswscale libplacebo; do
  copy_lib "$PREFIX/lib/$lib.so"
done
SYSLIB=/usr/lib/x86_64-linux-gnu
copy_lib "$SYSLIB/libass.so.9"
copy_lib "$SYSLIB/libdav1d.so.7"
copy_lib "$SYSLIB/libunibreak.so.5"
copy_lib "$SYSLIB/libdisplay-info.so.1"

for f in /out/*.so*; do
  patchelf --set-rpath '$ORIGIN' "$f"
  strip --strip-unneeded "$f"
done

# Manifiesto: versiones, configuración y textos de licencia.
mkdir -p /out/licenses
cp "ffmpeg-$FFMPEG_VERSION/COPYING.LGPLv2.1" /out/licenses/ffmpeg-LGPL-2.1.txt
cp libplacebo/LICENSE /out/licenses/libplacebo-LGPL-2.1.txt
cp mpv/LICENSE.LGPL /out/licenses/mpv-LGPL-2.1.txt
cp mpv/Copyright /out/licenses/mpv-Copyright.txt
cp /usr/share/doc/libass9/copyright /out/licenses/libass.txt
cp /usr/share/doc/libdav1d7/copyright /out/licenses/dav1d.txt
cp /usr/share/doc/libunibreak5/copyright /out/licenses/libunibreak.txt
cp /usr/share/doc/libdisplay-info1/copyright /out/licenses/libdisplay-info.txt
{
  echo "ffmpeg $FFMPEG_VERSION"
  echo "libplacebo $LIBPLACEBO_TAG $(git -C libplacebo rev-parse HEAD)"
  echo "mpv $MPV_TAG $(git -C mpv rev-parse HEAD)"
  echo "libass $(dpkg-query -W -f='${Version}' libass9)"
  echo "dav1d $(dpkg-query -W -f='${Version}' libdav1d7)"
  echo "libunibreak $(dpkg-query -W -f='${Version}' libunibreak5)"
  echo "libdisplay-info $(dpkg-query -W -f='${Version}' libdisplay-info1)"
  echo "ffmpeg-license: $(grep -E '^#define FFMPEG_LICENSE' "ffmpeg-$FFMPEG_VERSION/config.h" | cut -d'"' -f2)"
  echo "ffmpeg-configure: $(grep -E '^#define FFMPEG_CONFIGURATION' "ffmpeg-$FFMPEG_VERSION/config.h" | cut -d'"' -f2)"
  echo "mpv-gpl: $(grep -E '^#define HAVE_GPL ' mpv/build/config.h | awk '{print $3}')"
} > /out/MANIFEST.txt
cat /out/MANIFEST.txt
