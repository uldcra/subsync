# Licencias de lo que se distribuye

Inventario de los binarios y recursos que acompañarían a SubSync. Cada versión y licencia se ha comprobado en el archivo local indicado. Donde no se ha podido comprobar, se dice.

Esto es un inventario técnico, no asesoramiento legal.

## Linux x64

| Componente | Versión | Licencia | Dónde se ha comprobado |
|---|---|---|---|
| Electron | 45.8.2 | MIT | `node_modules/electron/package.json` (campo `license`); `node_modules/electron/dist/LICENSE` |
| Chromium (dentro de Electron) | Chrome/156.0.8078.159 | Varias (BSD y otras) | Cadena de versión en `node_modules/electron/dist/electron`; licencias en `node_modules/electron/dist/LICENSES.chromium.html`. No revisadas una a una. |
| FFmpeg dentro de Electron (`libffmpeg.so`) | No comprobada | LGPL 2.1 o posterior | Cadena «libavcodec license: LGPL version 2.1 or later» en `node_modules/electron/dist/libffmpeg.so`. `LICENSES.chromium.html` dice que las partes GPL opcionales no se usan por defecto; no se ha comprobado en este binario. |
| electron-libmpv | 1.2.6 | MIT | `node_modules/electron-libmpv/package.json` y `LICENSE.md` |
| libmpv | v0.42.0 (commit `b0841e8c4d156b8403dc1876c4cbd9011eb583f3`) | LGPL 2.1 o posterior, si se compila sin GPL | `vendor/libmpv/linux-x64/MANIFEST.txt`; `vendor/libmpv/linux-x64/licenses/mpv-LGPL-2.1.txt` y `mpv-Copyright.txt` |
| FFmpeg (bibliotecas) | 8.1.4 | LGPL 2.1 o posterior | `vendor/libmpv/linux-x64/MANIFEST.txt`; `vendor/libmpv/linux-x64/licenses/ffmpeg-LGPL-2.1.txt` |
| libplacebo | v7.387.0 | LGPL 2.1 | `vendor/libmpv/linux-x64/MANIFEST.txt`; `vendor/libmpv/linux-x64/licenses/libplacebo-LGPL-2.1.txt` |
| libass | 1:0.17.1-2build1 | ISC | `MANIFEST.txt`; `licenses/libass.txt` (bloque `Files: *`) |
| dav1d | 1.4.1-1build1 | BSD-2-Clause (el mismo fichero incluye el texto de la AOM Patent License 1.0) | `MANIFEST.txt`; `licenses/dav1d.txt` |
| libunibreak | 5.1-2build1 | Zlib (datos Unicode con licencia propia) | `MANIFEST.txt`; `licenses/libunibreak.txt` |
| libdisplay-info | 0.1.1-2build1 | Expat (MIT) | `MANIFEST.txt`; `licenses/libdisplay-info.txt` |
| Angular (`@angular/core`) | 22.3.4 | MIT | `package-lock.json`; `node_modules/@angular/core/LICENSE` |
| RxJS | 7.8.2 | Apache-2.0 | `node_modules/rxjs/package.json`; `node_modules/rxjs/LICENSE.txt` (cabecera: Apache License 2.0). Sí va en el paquete: `dist/subsync/browser/main.js` contiene su código (`BehaviorSubject`, `Observable`) y el mapa de fuentes lista `node_modules/rxjs/dist/esm/internal/`. Ningún fichero de `src/` lo importa directamente; llega a través de Angular. El `dist/` revisado es de 2026-12-26, 03:55. |
| IBM Plex Sans (`@fontsource/ibm-plex-sans`) | 6.0.0 | SIL OFL 1.1 | `node_modules/@fontsource/ibm-plex-sans/LICENSE` |
| IBM Plex Mono (`@fontsource/ibm-plex-mono`) | 6.0.0 | SIL OFL 1.1 | `node_modules/@fontsource/ibm-plex-mono/LICENSE` (leído: «Copyright © 2017 IBM Corp.», SIL Open Font License, Version 1.1). |

Las bibliotecas de libmpv se encuentran en `vendor/libmpv/linux-x64/` con estos nombres de soname: `libmpv.so.2`, `libavcodec.so.62`, `libavfilter.so.11`, `libavformat.so.62`, `libavutil.so.60`, `libswresample.so.6`, `libswscale.so.9`, `libplacebo.so.387`, `libass.so.9`, `libdav1d.so.7`, `libunibreak.so.5` y `libdisplay-info.so.1`.

### FFmpeg y mpv sin GPL

Lo que dice el MANIFEST (`vendor/libmpv/linux-x64/MANIFEST.txt`):

```
ffmpeg-license: LGPL version 2.1 or later
ffmpeg-configure: --prefix=/work/prefix --enable-shared --disable-static --disable-gpl --disable-nonfree --disable-programs --disable-doc --disable-network --disable-avdevice --disable-encoders --disable-muxers --disable-autodetect --enable-zlib --enable-libdav1d --enable-vaapi --enable-libdrm --enable-ffnvcodec --enable-nvdec --enable-cuvid
mpv-gpl: 0
```

- `--disable-gpl` y `--disable-nonfree` aparecen en la línea de configuración de FFmpeg. No aparece `--enable-version3`.
- `mpv-gpl: 0` indica que `HAVE_GPL` vale 0 en la compilación de mpv.
- El script de compilación usa `-Dgpl=false` para mpv (`scripts/libmpv/build-inside.sh`).

Dos matices:

- El propio `mpv-Copyright.txt` dice que `-Dgpl=false` «no crea por sí mismo» una licencia LGPL 2.1+, y que algunos ficheros no de programa conservan su licencia. Por eso la licencia de libmpv se marca como LGPL solo a partir de la compilación sin GPL, que el MANIFEST declara.
- Las bibliotecas externas que FFmpeg activa (dav1d, VAAPI, libdrm, ffnvcodec…) tienen sus propias licencias. Solo se han comprobado las de los ficheros de `licenses/`.

### Qué obliga la LGPL (resumen, no asesoramiento legal)

Se aplica a libmpv, a las bibliotecas de FFmpeg y a libplacebo. Según el texto de la LGPL 2.1 incluido en `vendor/libmpv/linux-x64/licenses/`:

1. **Bibliotecas dinámicas y sustituibles.** Las bibliotecas van como ficheros aparte (`resources/libmpv/` en la app empaquetada). electron-libmpv las carga en tiempo de ejecución (su README dice que libmpv «se carga dinámicamente»), así que el usuario puede sustituirlas por otra compatible.
2. **Textos de licencia.** Hay que incluir los textos de la LGPL 2.1 y de las demás licencias de la tabla. Están en `vendor/libmpv/linux-x64/licenses/`, que `electron-builder.yml` copia entera con `MANIFEST.txt`.
3. **Código fuente.** Hay que ofrecer el código fuente de las bibliotecas LGPL distribuidas, incluidas las versiones modificadas si las hubiera. El origen de FFmpeg, libplacebo y mpv está en `scripts/libmpv/build-inside.sh` (tarball de FFmpeg y clones de libplacebo y mpv en los tags indicados). El de libass, dav1d, libunibreak y libdisplay-info sale de paquetes de Ubuntu; **por averiguar** dónde se ofrecería su código.

Falta decidir cómo se ofrecerá ese código fuente en una distribución real. La licencia de la app está pendiente (decisión D-06 en `specs/especificacion.md`).

## Windows y macOS

**Sin revisar hasta tener una compilación real.** No hay en `vendor/` ninguna biblioteca para estos sistemas (solo existe `vendor/libmpv/linux-x64/`), ni licencias ni MANIFEST. Las bibliotecas que compilan `scripts/libmpv/build-windows.sh` y `build-macos.sh` son las de sus listas cerradas (`is_reviewed` en el primero, `add_formula` en el segundo). Una biblioteca nueva detiene la compilación hasta revisar su licencia.

- Las versiones de libmpv, FFmpeg y libplacebo son las de `scripts/libmpv/versions.sh`, las mismas en los tres sistemas. Las versiones y los textos de las demás bibliotecas solo se conocerán al compilar, en `MANIFEST.txt` y `licenses/` de cada carpeta `vendor/libmpv/<plataforma>/`.
- De gettext solo se admite libintl (LGPL 2.1). El resto de gettext es GPL y detiene la compilación.
- FreeType se usa con la licencia FTL. La FTL pide citar FreeType en la documentación, así que hay que añadir esta mención a la documentación de la app: «Partes de este software son copyright © The FreeType Project (www.freetype.org). Todos los derechos reservados.»
- Electron (MIT) y electron-libmpv (MIT) son los mismos paquetes npm para todas las plataformas, pero sus binarios de Windows y macOS no se han revisado.

No dar por cumplido M-5 hasta tener esas carpetas y revisar sus textos.
