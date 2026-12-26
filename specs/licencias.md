# Licencias de lo que se distribuye

Inventario de los binarios y recursos que acompañan a SubSync. Cada versión y licencia se ha comprobado en el archivo local o en la URL indicada. Donde no se ha podido comprobar, se dice.

Esto es un inventario técnico, no asesoramiento legal.

## Estado de M-5 en Linux x64

**M-5 se cumple en Linux:** se conoce la licencia de cada binario y los textos van dentro del paquete (comprobado en el del 2026-12-26). Las entradas de Chromium no se han revisado una a una. Antes de distribuir falta decidir:

1. **El AppImage**, que lleva dos bibliotecas GPL 3 (ver «Licencias problemáticas»). El `.deb` no las lleva.
2. **Cómo se ofrece el código fuente** de lo que es LGPL.

M-5 de Windows y macOS no está revisado (ver el final).

## Cómo se ha revisado

- Paquete revisado: `release/linux-unpacked/`, `release/subsync_0.0.0_amd64.deb` y `release/SubSync-0.0.0.AppImage`, del 2026-12-26.
- El `.deb` lleva los mismos binarios que `linux-unpacked`. El AppImage añade su arranque y seis bibliotecas en `usr/lib/`.
- Herramientas: `file`, `readelf`, `strings`, `unsquashfs`, `dpkg-deb`, y la imagen local de compilación de libmpv.

## Linux x64

### La app y sus paquetes npm

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| Angular (`@angular/core` y demás) | 22.3.4 | MIT | `package-lock.json`; `node_modules/@angular/core/LICENSE` |
| RxJS | 7.8.2 | Apache-2.0 | `node_modules/rxjs/package.json` y `LICENSE.txt`. Llega a través de Angular y va en `main.js` |
| IBM Plex Sans (`@fontsource/ibm-plex-sans`) | 6.0.0 | SIL OFL 1.1 | `node_modules/@fontsource/ibm-plex-sans/LICENSE` |
| IBM Plex Mono (`@fontsource/ibm-plex-mono`) | 6.0.0 | SIL OFL 1.1 | `node_modules/@fontsource/ibm-plex-mono/LICENSE` |
| electron-libmpv | 1.2.6 | MIT | `node_modules/electron-libmpv/package.json` y `LICENSE.md` |
| `public/favicon.ico` | El de la plantilla de Angular CLI | MIT (paquete `@schematics/angular`). El logotipo es de Angular | Idéntico (md5) a `favicon.ico.template` de `node_modules/@schematics/angular` |
| Iconos de `.deb` y AppImage | Los de electron-builder 26.18.0 por defecto | MIT (paquete `app-builder-lib`). El logotipo es de Electron | Idénticos (md5) a `app-builder-lib/templates/icons/electron-linux/` |
| `AppRun` del AppImage y scripts del `.deb` | electron-builder 26.18.0 | MIT | `node_modules/app-builder-lib` |

El código de `dist-electron/` es solo el de la app: no incluye paquetes de `node_modules`.

### Electron

Los binarios son idénticos a los de `node_modules/electron/dist/`.

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| `subsync` (Electron) | Electron 45.8.2 | MIT | `node_modules/electron/package.json`; `LICENSE.electron.txt` |
| Chromium y Node.js, dentro de `subsync` | Chrome 156.0.8078.159; Node 24.24.0 | Varias: BSD, MIT, Apache-2.0, MPL, LGPL y otras | Cadenas del binario; `LICENSES.chromium.html`. No revisadas una a una |
| `libffmpeg.so` | FFmpeg `git-2026-08-25-e5441fe421` (libavcodec 63.8.101) | LGPL 2.1 o posterior, sin GPL | `avcodec_license()` y `avutil_license()` de la propia biblioteca |
| libopus, dentro de `libffmpeg.so` | No comprobada | BSD-3-Clause | Aparece el códec `libopus`; entrada «opus» de `LICENSES.chromium.html` |
| `libvk_swiftshader.so` (SwiftShader) | La de Chromium 156.0.8078.159 | Apache-2.0 | `LICENSES.chromium.html` |
| `libvulkan.so.1` (Vulkan-Loader) | La de Chromium 156.0.8078.159 | Apache-2.0, con excepciones | `LICENSES.chromium.html`, «Vulkan Loader Components» |
| `chrome_crashpad_handler` (Crashpad) | La de Chromium 156.0.8078.159 | Apache-2.0 | `LICENSES.chromium.html`; cadena «The Crashpad Authors» |
| `chrome-sandbox` | La de Chromium 156.0.8078.159 | BSD-3-Clause | `LICENSES.chromium.html`, «The Chromium Project» |
| Datos: `*.pak`, `icudtl.dat`, instantáneas de V8 | Los de Electron | Las de Chromium; ICU con licencia Unicode | `LICENSES.chromium.html` |

`libffmpeg.so` trae decodificadores H.264 y AAC. Las patentes de esos formatos son un asunto distinto de la licencia y no se han revisado.

### Módulo nativo

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| `electron-libmpv.node` y `electron-libmpv-helper` | 1.2.6, con el parche de `scripts/patch-engine.mjs` | MIT | `node_modules/electron-libmpv/LICENSE.md` |
| node-addon-api, incrustado en el `.node` | 7.1.1 | MIT | `binding.gyp`; `node_modules/node-addon-api/LICENSE.md` |
| Cabeceras de mpv usadas por el módulo | Las que trae el paquete | ISC | Cabeceras en `node_modules/electron-libmpv/mpv/` |

Se compilan en el equipo que empaqueta. `libstdc++`, `libgcc_s` y `libc` son las del sistema y no se copian.

### libmpv y sus bibliotecas

Van en `resources/libmpv/`.

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| libmpv (`libmpv.so.2`) | v0.42.0 (commit `b0841e8c4d156b8403dc1876c4cbd9011eb583f3`) | LGPL 2.1 o posterior | `MANIFEST.txt` (`mpv-gpl: 0`); `licenses/mpv-LGPL-2.1.txt` y `mpv-Copyright.txt` |
| FFmpeg (`libavcodec.so.62`, `libavfilter.so.11`, `libavformat.so.62`, `libavutil.so.60`, `libswresample.so.6`, `libswscale.so.9`) | 8.1.4 | LGPL 2.1 o posterior. Ningún fichero compilado es GPL (ver abajo) | `MANIFEST.txt`; `licenses/ffmpeg-LGPL-2.1.txt`; cabeceras de las fuentes compiladas |
| libplacebo (`libplacebo.so.387`) | v7.387.0 (commit `275f7dea27924cdd34ab2e6c20e448b6bc4fab65`) | LGPL 2.1 o posterior | `MANIFEST.txt`; `licenses/libplacebo-LGPL-2.1.txt` |
| libass (`libass.so.9`) | 1:0.17.1-2build1 | ISC; partes NTP y Unlicense | `MANIFEST.txt`; `licenses/libass.txt` |
| dav1d (`libdav1d.so.7`) | 1.4.1-1build1 | BSD-2-Clause (el fichero incluye la AOM Patent License 1.0) | `MANIFEST.txt`; `licenses/dav1d.txt` |
| libunibreak (`libunibreak.so.5`) | 5.1-2build1 | Zlib; datos Unicode con licencia propia | `MANIFEST.txt`; `licenses/libunibreak.txt` |
| libdisplay-info (`libdisplay-info.so.1`) | 0.1.1-2build1 | Expat (MIT) | `MANIFEST.txt`; `licenses/libdisplay-info.txt` |

`ffmpeg-configure` del MANIFEST incluye `--disable-gpl` y `--disable-nonfree`. No incluye `--enable-version3`.

### Código de terceros incrustado en esas bibliotecas

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| Código de libjpeg (IJG) en FFmpeg | El de FFmpeg 8.1.4 | IJG. Obliga a citar al Independent JPEG Group | `LICENSE.md` de FFmpeg; objetos `jfdctfst.o`, `jfdctint.o` y `jrevdct.o` |
| Ficheros de FFmpeg con licencia permisiva | 8.1.4 | MIT, ISC, BSD y zlib | Cabeceras de los ficheros de los que depende la compilación |
| `x86inc.asm` en FFmpeg | 8.1.4 | ISC | `libavutil/x86/x86inc.asm` |
| Partes de mpv: `ta/`, API cliente y otras | v0.42.0 | ISC | Cabeceras de las fuentes compiladas |
| `scaletempo2` de Chromium, en libmpv | v0.42.0 | BSD-3-Clause | `audio/filter/af_scaletempo2_internals.h` |
| Grano de película y desentrelazado, en libplacebo | v7.387.0 | MIT (además de LGPL) | Cabeceras de `film_grain_av1.c`, `film_grain.h` y `deinterlacing.h` |
| Filtros derivados de Glumpy, en libplacebo | v7.387.0 | BSD | Comentario de `src/filters.c` |
| Cargador generado con glad | 2.0.8 | (WTFPL o CC0-1.0) y Apache-2.0 | `build/src/opengl/include/glad/gl.h`; `3rdparty/glad/LICENSE` |
| nv-codec-headers (FFmpeg y mpv) | 12.1.14.0-1 | MIT | Paquete `libffmpeg-nvenc-dev` de la imagen; cabeceras `ffnvcodec/` |
| Cabeceras de PipeWire y SPA, en libmpv | 1.0.5-1ubuntu3.3 | MIT | Paquete `libpipewire-0.3-dev` de la imagen; SPDX de las cabeceras |
| `pnp.ids` de hwdata, en libdisplay-info | hwdata 0.379-1 | GPL 2+ o XFree86 1.0, a elegir. Se usa XFree86 1.0 | Registro de compilación de Ubuntu en Launchpad; `LICENSE` de hwdata v0.379 |

libplacebo trae `fast_float` y `Vulkan-Headers` como submódulos. Vulkan está desactivado y `fast_float` solo se usa si falta `std::from_chars`; no se han anotado avisos suyos.

### AppImage

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| Arranque (`type2-runtime`) | 20251108 | MIT | Idéntico a `runtimes/runtime-x64` del toolset appimage 1.0.3; texto embebido en el binario |
| libfuse, enlazada en el arranque | 3.15.0, modificada por type2-runtime (`mount.c`) | LGPL 2.1 | Cadena «3.15.0»; `runtime-licenses.tsv` de electron-builder-binaries |
| squashfuse, en el arranque | 0.5.2 | BSD-2-Clause | Cadena «squashfuse 0.5.2»; mismo fichero |
| musl, en el arranque | 1.2.5 | MIT | `runtime-licenses.tsv` |
| zstd, en el arranque | 1.5.6 | BSD (o GPL 2, a elegir) | `runtime-licenses.tsv` |
| zlib, en el arranque | 1.3.1 | Zlib | Cadena «inflate 1.3.1»; mismo fichero |
| mimalloc, en el arranque | 2.1.7 | MIT | Cadenas «mimalloc»; `runtime-licenses.tsv`. El texto embebido no lo cita |
| `usr/lib/libXss.so.1` | libxss 1:1.2.2-1 (Ubuntu 18.04) | MIT (X11) | Idéntica al paquete de Ubuntu; su `copyright` |
| `usr/lib/libXtst.so.6` | libxtst 2:1.2.3-1 | MIT (X11) | Idéntica al paquete de Ubuntu; su `copyright` |
| `usr/lib/libgconf-2.so.4` | gconf 3.2.6-4ubuntu1 | LGPL 2 o posterior | Idéntica al paquete de Ubuntu; su `copyright` |
| `usr/lib/libnotify.so.4` | libnotify 0.7.7-3ubuntu0.18.04.1 | LGPL 2.1 o posterior | Build ID igual en `debuginfod.ubuntu.com`; su `copyright` |
| `usr/lib/libindicator3.so.7` | libindicator 16.10.0+18.04.20180321.1-0ubuntu1 | **GPL 3** | Idéntica al paquete de Ubuntu; su `copyright` |
| `usr/lib/libappindicator3.so.1` | libappindicator 12.10.1+18.04.20200408.1-0ubuntu1 | **GPL 3** el conjunto; `app-indicator.c` es LGPL 2.1 o 3 | Build ID en `debuginfod.ubuntu.com`; su `copyright`; `generate-id.c` (GPL 3) está en `src/Makefile.am` |

El arranque no se ha compilado aquí. Las versiones de musl, zstd y mimalloc salen del fichero de electron-builder-binaries, no del binario.

## Licencias problemáticas

### GPL dentro de FFmpeg: resuelto

`libavfilter/perlin.c`, `libavfilter/qp_table.c` y `qp_table.h` dicen en su cabecera «GNU General Public License, version 2 or later», y se compilaban aunque se use `--disable-gpl`. Entraban por los filtros `perlin` y `codecview`, que la app no usa.

- Ahora se compila con `--disable-filter=codecview,perlin` en los tres sistemas. En Linux está recompilado; en Windows y macOS, sin ejecutar.
- `scripts/libmpv/check-ffmpeg-gpl.sh` revisa las fuentes y cabeceras de cada objeto y falla si alguna es GPL. Con la compilación anterior fallaba con esos tres archivos; con la nueva revisa 2970 y no encuentra ninguno.
- `beforePack` rechaza una libmpv compilada sin esa opción.

### GPL 3 en el AppImage

electron-builder copia `libindicator3` y `libappindicator3` en el AppImage. El `.deb` no las lleva (solo recomienda `libappindicator3-1` del sistema). La app no crea icono de bandeja.

Opciones, sin probar: quitar esas bibliotecas con un toolset propio (variable `APPIMAGE_TOOLS_PATH`), dejar de distribuir AppImage, o mantenerlas cumpliendo la GPL 3.

## Textos dentro del paquete

| Carpeta del paquete | Contenido | Origen |
|---|---|---|
| Raíz | `LICENSE.electron.txt`, `LICENSES.chromium.html` | Los pone electron-builder |
| `resources/libmpv/licenses/` | libmpv, FFmpeg, libplacebo, libass, dav1d, libunibreak, libdisplay-info | `vendor/libmpv/<plataforma>/licenses/` |
| `resources/app.asar.unpacked/node_modules/electron-libmpv/` | `LICENSE.md` | El paquete npm |
| `resources/licenses/` | Angular y RxJS | `dist/subsync/3rdpartylicenses.txt` |
| `resources/licenses/` | OFL de IBM Plex Sans y Mono, node-addon-api | `node_modules/` |
| `resources/licenses/` | `avisos-libmpv.txt` (incluye la cita del IJG) | `licenses/comun/` |
| `resources/licenses/linux/` | Avisos de cabeceras, hwdata, bibliotecas y arranque del AppImage | `licenses/linux/` |

- Los tres primeros ya viajaban. Los de `resources/licenses/` son nuevos y van también en Windows y macOS, salvo la carpeta `linux/`.
- `beforePack` detiene el empaquetado si falta alguno de los nuevos. `3rdpartylicenses.txt` solo existe tras una compilación de producción.
- Los ficheros de `licenses/` son copias de textos originales. Hay que revisarlos si cambian las versiones de libmpv, las cabeceras de la imagen de compilación o el toolset del AppImage. Nada lo comprueba solo.
- `linux/` también va en el `.deb`, aunque no lleve las bibliotecas del AppImage.

## Código fuente (LGPL y GPL)

Todas las direcciones respondían el 2026-12-26.

| Componente | Versión | Licencia | Fuente |
|---|---|---|---|
| FFmpeg | 8.1.4 | LGPL | https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz |
| mpv | v0.42.0 | LGPL | https://github.com/mpv-player/mpv/tree/b0841e8c4d156b8403dc1876c4cbd9011eb583f3 |
| libplacebo | v7.387.0 | LGPL | https://github.com/haasn/libplacebo/tree/275f7dea27924cdd34ab2e6c20e448b6bc4fab65 |
| FFmpeg de Electron | `e5441fe421` | LGPL | https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/e5441fe421 |
| Partes LGPL de Chromium | 156.0.8078.159 | LGPL | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.159 y https://github.com/electron/electron/tree/v45.8.2 |
| libfuse | 3.15.0 | LGPL | https://github.com/libfuse/libfuse/releases/download/fuse-3.15.0/fuse-3.15.0.tar.xz, con el parche de https://github.com/AppImage/type2-runtime/tree/20251108 |
| gconf | 3.2.6-4ubuntu1 | LGPL | https://launchpad.net/ubuntu/+source/gconf/3.2.6-4ubuntu1 |
| libnotify | 0.7.7-3ubuntu0.18.04.1 | LGPL | https://launchpad.net/ubuntu/+source/libnotify/0.7.7-3ubuntu0.18.04.1 |
| libindicator | 16.10.0+18.04.20180321.1-0ubuntu1 | GPL 3 | https://launchpad.net/ubuntu/+source/libindicator/16.10.0+18.04.20180321.1-0ubuntu1 |
| libappindicator | 12.10.1+18.04.20200408.1-0ubuntu1 | GPL 3 / LGPL | https://launchpad.net/ubuntu/+source/libappindicator/12.10.1+18.04.20200408.1-0ubuntu1 |

Las bibliotecas copiadas de Ubuntu 24.04 en `resources/libmpv/` no son LGPL. Su fuente, por referencia:

| Componente | Versión | Licencia | Fuente |
|---|---|---|---|
| libass | 1:0.17.1-2build1 | ISC | https://launchpad.net/ubuntu/+source/libass/1:0.17.1-2build1 |
| dav1d | 1.4.1-1build1 | BSD-2-Clause | https://launchpad.net/ubuntu/+source/dav1d/1.4.1-1build1 |
| libunibreak | 5.1-2build1 | Zlib | https://launchpad.net/ubuntu/+source/libunibreak/5.1-2build1 |
| libdisplay-info | 0.1.1-2build1 | Expat | https://launchpad.net/ubuntu/+source/libdisplay-info/0.1.1-2build1 |

### Modificaciones en Linux

- **FFmpeg:** los ficheros de `vendor/.cache/` son idénticos a los del tarball publicado. `scripts/libmpv/build-inside.sh` no aplica parches.
- **mpv y libplacebo:** `git status` limpio en los commits de la tabla. Sin parches.
- **Binarios:** el script cambia el `rpath` y quita símbolos (`patchelf`, `strip`) a todo lo que copia, incluidas las bibliotecas de Ubuntu. No cambia el código fuente.
- **electron-libmpv (MIT):** sí se parchea (`scripts/patch-engine.mjs`).

### Cómo ofrecer el código: por decidir

- Publicar junto a cada descarga un archivo con las fuentes exactas y los scripts de compilación. No depende de terceros.
- Acompañar el programa de una oferta escrita, o de enlaces a las direcciones de arriba. Hay que comprobar qué admite cada licencia y mantener los enlaces.

## Qué obliga la LGPL (resumen, no asesoramiento legal)

Se aplica a libmpv, a las bibliotecas de FFmpeg y a libplacebo. Según el texto de la LGPL 2.1 incluido en `vendor/libmpv/linux-x64/licenses/`:

1. **Bibliotecas dinámicas y sustituibles.** Van como ficheros aparte en `resources/libmpv/`. electron-libmpv las carga en tiempo de ejecución, así que el usuario puede sustituirlas por otras compatibles.
2. **Textos de licencia.** Hay que incluirlos (ver la tabla de textos).
3. **Código fuente.** Hay que ofrecer el de las bibliotecas distribuidas, con sus modificaciones si las hubiera.

La licencia de la app está pendiente (decisión D-06 en `specs/especificacion.md`). El `.deb` declara `License: unknown`.

## Sin comprobar

- Las entradas de `LICENSES.chromium.html`, una a una. La lista incluye componentes de otras plataformas y no se sabe cuáles acaban en el binario de Linux.
- Las versiones exactas de SwiftShader y Vulkan-Loader.
- Que las bibliotecas copiadas de Ubuntu no incrusten algo más que lo anotado. Solo se revisaron sus ficheros `copyright`, las cadenas de libdisplay-info y sus dependencias.
- El código de las cabeceras del sistema que solo declaran (libva, libdrm, EGL, ALSA, PulseAudio): no se han anotado avisos suyos.
- Patentes (H.264, AAC, AV1).

## Windows y macOS

**Sin revisar hasta tener una compilación real.** No hay en `vendor/` ninguna biblioteca para estos sistemas (solo existe `vendor/libmpv/linux-x64/`), ni licencias ni MANIFEST. Las bibliotecas que compilan `scripts/libmpv/build-windows.sh` y `build-macos.sh` son las de sus listas cerradas (`is_reviewed` en el primero, `add_formula` en el segundo). Una biblioteca nueva detiene la compilación hasta revisar su licencia.

- Las versiones de libmpv, FFmpeg y libplacebo son las de `scripts/libmpv/versions.sh`, las mismas en los tres sistemas. Las versiones y los textos de las demás bibliotecas solo se conocerán al compilar, en `MANIFEST.txt` y `licenses/` de cada carpeta `vendor/libmpv/<plataforma>/`.
- FFmpeg es la misma fuente y se compila con las mismas exclusiones. El control de archivos GPL también se ejecuta ahí.
- `avisos-libmpv.txt` se ha sacado de la compilación de Linux. Puede faltar código propio de cada plataforma.
- De gettext solo se admite libintl (LGPL 2.1). El resto de gettext es GPL y detiene la compilación.
- FreeType se usa con la licencia FTL. La FTL pide citar FreeType en la documentación, así que hay que añadir esta mención a la documentación de la app: «Partes de este software son copyright © The FreeType Project (www.freetype.org). Todos los derechos reservados.»
- Electron (MIT) y electron-libmpv (MIT) son los mismos paquetes npm para todas las plataformas, pero sus binarios de Windows y macOS no se han revisado.

No dar por cumplido M-5 hasta tener esas carpetas y revisar sus textos.
