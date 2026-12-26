# Decisiones técnicas

Las decisiones de producto (D-01 a D-08) están en `especificacion.md`. Aquí van las de implementación.

| ID | Decisión | Motivo |
|---|---|---|
| T-01 | El motor es `electron-libmpv` 1.2.6, detrás de `PlayerEngine` | Entrega el vídeo por textura compartida sin relajar `contextIsolation`, `nodeIntegration` ni `sandbox`. Cambiar de motor no afecta a la interfaz |
| T-02 | libmpv y FFmpeg se compilan en un contenedor (`scripts/libmpv/`), sin GPL y sin red | D-06. La libmpv de las distribuciones suele ser GPL |
| T-03 | Si se carga otra libmpv distinta de la nuestra, el motor no arranca | El paquete recurre a la del sistema si falla la incluida; cambiaría la licencia y el comportamiento sin avisar |
| T-04 | Se exige textura compartida: no hay alternativa por software | Es el criterio de la entrega 0. Sin ella se muestra un error |
| T-05 | `scripts/patch-engine.mjs` parchea el módulo en Linux para probar antes búferes GBM lineales | Con GPU AMD, Electron rechaza los búferes en mosaico y el vídeo sale negro. Al actualizar el paquete hay que revisar el parche; si no encaja, la instalación falla a propósito |
| T-06 | El preload pinta los fotogramas en un `<canvas>` | El fotograma no cruza al código de la página |
| T-07 | La interfaz se sirve con el esquema `app://` y una CSP sin `unsafe-inline`; los estilos de Angular usan un nonce | Evita `file://` y limita lo que puede ejecutar la página |
| T-08 | `inlineCritical: false` en `angular.json` | El CSS crítico en línea usa un `onload` que la CSP bloquea |
| T-09 | `mpv.conf` impide scripts, listas, referencias externas y red | El archivo que abre el usuario no debe poder ejecutar ni descargar nada |
| T-10 | El motor avisa de la posición diez veces por segundo | Es suficiente para el reloj y evita saturar el IPC |
| T-11 | El banco del motor (`SUBSYNC_LAB=1`) solo existe en desarrollo | La app empaquetada se prueba con su interfaz real |
| T-12 | IBM Plex se incluye con `@fontsource` | La app funciona sin conexión |
| T-13 | La página no ve rutas: usa un `fileId` opaco (UUID) que el proceso principal asocia a la ruta en `files.json` | La ruta no sale del proceso principal (`electron/storage.ts`) |
| T-14 | Escritura atómica: archivo temporal en la misma carpeta, sincronizado y renombrado; si falla, el original queda intacto. Antes de sobrescribir, si el archivo no coincide con lo último que guardó la app, se copia como «nombre.original.srt». Si esa copia ya existe con otro contenido, «nombre.original-2.srt», y así hasta el 100. Si la copia existente es idéntica, no se crea otra. Solo se hace con pistas que la app ya conocía | D-02 y RF-50 (`electron/subtitle-files.ts`, `electron/atomic-write.ts`) |
| T-15 | Extractor Matroska propio, sin dependencias externas (`electron/ebml.ts`, `electron/matroska.ts`). Solo saca pistas de texto (UTF-8, ASCII, ASS y SSA) de MKV y WebM. Otros contenedores y bloques entrelazados dan «unsupported»; las pistas de imagen no se extraen | RF-13 sin cargar el vídeo en memoria |
| T-16 | Identidad del vídeo: SHA-256 del tamaño, de 64 KiB del inicio, del medio y del final, y de la duración redondeada al segundo (`electron/video-id.ts`) | RF-64 sin leer el archivo entero |
| T-17 | Un arrastre o una escritura seguida es un solo paso de deshacer. Escribir en la misma frase seguido sustituye el paso actual; un arrastre se calcula siempre desde el estado de inicio. El historial guarda 200 pasos por pista (`core/history.ts`, `src/app/subtitle-store.ts`) | RF-25 y RF-41 |
| T-18 | La línea de tiempo dibuja solo el intervalo visible con un margen, más la frase seleccionada y la del tabulador (`src/app/timeline.ts`). La lista del editor no virtualiza: dibuja todas las frases que pasan el filtro de búsqueda (`src/app/editor-panel.ts`) | Evitar pintar todos los bloques de la línea. La lista queda pendiente de revisar si hace falta |
| T-19 | Datos en `userData/datos`. `SUBSYNC_DATA` cambia la carpeta de datos solo en desarrollo, nunca en la app empaquetada (`electron/main.ts`) | Probar sin tocar los datos reales. RF-65 |
| T-20 | Límites del SRT: se pierden las coordenadas que siguen a la línea de tiempo (X1, Y1 y similares); al guardar se renumera según el orden por inicio; UTF-16 no se admite y se lee como Windows-1252 marcado como dudoso (`core/srt.ts`, `core/encoding.ts`) | Formato mínimo. RF-12 conserva textos, etiquetas y bloques mal formados |
| T-21 | Deshacer enlazado: un paso conjunto enlaza los dos estados por identidad de objeto (`WeakMap`). Los historiales siguen separados por pista (RF-25) | Sobrevive a «Guardar como…», que cambia la clave de la pista. Usado por RF-37 |
| T-22 | Linux: el `.deb` instala un perfil de AppArmor con `userns` para `/opt/SubSync/subsync`. El AppImage no lo tiene (`--no-sandbox` en Ubuntu 24.04 o posterior) (`electron-builder.yml`) | Mantener el sandbox de Chromium en Ubuntu 24.04 o posterior. Probado con `apparmor_parser` y `apt-get install -s`; falta instalarlo de verdad |
| T-23 | `beforePack` (`scripts/check-libmpv.mjs`) detiene el empaquetado si falta la libmpv del sistema de destino, sus licencias o un MANIFEST sin GPL | Evitar instaladores sin motor o con GPL (D-06). Probado pidiendo Windows y macOS sin libmpv |
| T-24 | Versiones comunes de libmpv, FFmpeg y libplacebo en `scripts/libmpv/versions.sh`. Listas cerradas de bibliotecas de terceros en `build-windows.sh` y `build-macos.sh`; una nueva detiene la compilación | Mismas versiones en los tres sistemas. Cada biblioteca nueva pasa por revisión de licencia |
| T-25 | macOS: mpv sin Cocoa, con un parche de una línea en `meson.build` que compila `osdep/utils-mac.c`. El vídeo se decodifica con `videotoolbox-copy` | Cocoa obliga a compilar Swift, que sin Vulkan no compila (mpv 0.42.0). CoreAudio necesita `utils-mac.c`. Sin medir 1080p |
| T-26 | macOS: firma ad hoc, sin hardened runtime y sin notarizar (`electron-builder.yml`) | Sin certificado. Con firma ad hoc, la validación de bibliotecas del hardened runtime impide cargar los frameworks de Electron y las dylib. Gatekeeper avisa |
| T-27 | Instaladores de Windows y macOS con flujo de GitHub manual (`.github/workflows/empaquetar.yml`), un equipo por arquitectura, artefactos sin publicar | El módulo nativo y libmpv son de la máquina que compila. No se publican versiones. Nunca se ha lanzado |
