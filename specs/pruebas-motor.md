# Pruebas del motor

Cómo se comprueba la entrega 0 (`specs/entregas/0-prueba-motor.md`) y dónde están sus resultados. Las comprobaciones M-1 a M-5 vienen de esa entrega.

## Resultados en Linux

| ID | Comprobación | Resultado |
|---|---|---|
| M-1 | Un MKV con dos audios y subtítulos internos se ve con un botón y un texto HTML encima, y ambos responden | CORRECTA, 2026-12-26, KDE Wayland. 150 fotogramas pintados en 5,00 s, 0 descartados, backend `egl-dmabuf` (textura compartida). Prueba M-1 de `tests/e2e/motor.spec.ts`: el lienzo tiene imagen, el texto y el botón están encima y el botón responde |
| M-2 | Se cambia de audio, se busca una posición, se pausa y se varía la velocidad | CORRECTA, 2026-12-26, KDE Wayland. Velocidad medida 2,00×. Prueba M-2 de `tests/e2e/motor.spec.ts`: cambio de audio con la posición seguida, salto a 00:30, pausa estable y velocidad 2× frente al reloj |
| M-3 | Se obtiene la lista de pistas internas, distinguiendo texto de imagen | CORRECTA, 2026-12-26, KDE Wayland. Prueba M-3 de `tests/e2e/motor.spec.ts`: audios `eng` y `spa`; subtítulos `spa` y `eng` como texto y `fre` como imagen |
| M-4 | Funciona empaquetada | NO CUMPLE, 2026-12-26, Ubuntu 26.04, KDE Wayland. Las 51 e2e de la interfaz (pantalla virtual) y las 2 de `pantalla.spec.ts` (pantalla real) pasan contra `release/linux-unpacked/subsync` con sandbox desde la terminal de VS Code, pero en Ubuntu 24.04 o posterior el AppImage corre sin sandbox de Chromium (AppRun añade `--no-sandbox`). Fuera de VS Code, `release/linux-unpacked/subsync` no arranca por el SUID sandbox. El `.deb` con perfil de AppArmor es la salida elegida, pero no se ha instalado para probarlo: sigue sin cumplir. Ver «Problema abierto: sandbox». AppImage sin bibliotecas GPL 3 (T-31), 2026-12-26: contra su contenido extraído, con sandbox desde la terminal de VS Code, las 51 de `reproductor` y `subtitulos` en pantalla virtual y las 2 de `pantalla.spec.ts` en pantalla real (301 fotogramas en 10,03 s, 0 descartados). El archivo AppImage, con `APPIMAGE_EXTRACT_AND_RUN=1` y `--no-sandbox`: 12 de 12 de `reproductor.spec.ts`, en pantalla virtual. Sin abrirlo con FUSE fuera de VS Code |
| M-5 | Se conoce la licencia de cada binario que se distribuiría | CORRECTA en Linux, 2026-12-26: inventario en `licencias.md` y textos dentro del paquete. Las licencias de Chromium no se han revisado una a una. Los dos formatos, `.deb` y AppImage, se distribuyen sin bibliotecas GPL 3 (T-31). Windows y macOS, sin revisar |

Prueba de aislamiento (`tests/e2e/motor.spec.ts`, fuera de M-1 a M-5): CORRECTA, 2026-12-26, KDE Wayland. La página no tiene `require` ni `process`, el puente solo expone funciones y `platform` como texto, no hay `--no-sandbox`, el proceso de la página tiene filtro seccomp activo (`Seccomp: 2`) y `contextIsolation`, `nodeIntegration` y `sandbox` valen `true`, `false` y `true`.

Las cuatro pruebas de `tests/e2e/motor.spec.ts` pasaron el 2026-12-26 (4 de 4), en pantalla real. La prueba de M-1 no comprueba la resolución.

1080p: CORRECTA, 2026-12-26, KDE Wayland, pantalla de 1920×1080. `tests/e2e/pantalla.spec.ts` abre la app real con sandbox en pantalla completa: fotogramas de 1920×1080, 300 pintados en 10,00 s, 0 descartados, `egl-dmabuf`, y un control HTML encima que responde. Pasa en desarrollo y contra `release/linux-unpacked/subsync`. A mano, contra la empaquetada, tampoco se pierden fotogramas con H.264 a 60 fps, HEVC de 10 bits y AV1 de 10 bits a 23,976 fps (vídeos sintéticos de 8 a 15 Mb/s).

Criterio de «el motor cumple» (entrega 0): 1080p por textura compartida sin fotogramas perdidos con el HTML encima respondiendo; M-2 y M-3 funcionan; la versión empaquetada hace lo mismo. Si solo funciona el renderizado por software, o hace falta relajar `contextIsolation`, `nodeIntegration` o `sandbox`, el motor no cumple.

### Problema abierto: sandbox

En Ubuntu 24.04 o posterior, AppArmor restringe los espacios de nombres de usuario sin privilegios (`kernel.apparmor_restrict_unprivileged_userns=1`):

- Fuera de VS Code, el AppImage arranca, pero AppRun añade `--no-sandbox`. `release/linux-unpacked/subsync` y `electron .` (y `npm start`) no arrancan: «The SUID sandbox helper binary was found, but is not configured correctly».
- Desde la terminal de VS Code (snap), `npm start` y la carpeta arrancan con sandbox. El AppImage no arranca por FUSE.

Por eso M-4 no cumple el criterio de la entrega 0, que exige no relajar el sandbox. La salida elegida es un paquete `.deb`, que instala un perfil de AppArmor con permiso `userns` para `/opt/SubSync/subsync` (`electron-builder.yml`). Comprobado el 2026-12-26: `apparmor_parser` acepta el perfil y `apt-get install -s` resuelve las dependencias. Pide glibc 2.38 o posterior. **Pendiente:** instalar el `.deb` de verdad y comprobar que arranca fuera de VS Code. Hasta entonces, M-4 sigue sin cumplir.

## Cómo repetirlo en Linux

### Requisitos

- Linux x64. Es la única plataforma con libmpv compilado en `vendor/libmpv/linux-x64/`.
- Node.js. `package.json` no fija versión; `scripts/build-electron.mjs` compila con `target: 'node24'`. **Por confirmar** la versión mínima.
- npm 11.21.3 (`packageManager` de `package.json`).
- podman o docker, sin root, para `npm run build:libmpv` (`scripts/libmpv/build.sh`).
- ffmpeg en el `PATH`, para `npm run fixtures` (`tests/fixtures/make-video.sh`).
- Para el modo GPU en ejecución, `libgbm` y `libEGL` (requisito de runtime que indica el README de electron-libmpv).

### Pasos

```bash
npm install                 # postinstall: scripts/patch-engine.mjs aplica el parche y recompila electron-libmpv
npm run build:libmpv        # solo si falta vendor/libmpv/linux-x64/; compila libmpv en un contenedor
npm run fixtures            # genera tests/fixtures/generated/prueba.mkv e imagen.sup
npm run motor               # compila Electron y abre el laboratorio (SUBSYNC_LAB=1, scripts/run-lab.mjs)
npm run e2e                 # ng build + playwright test sobre tests/e2e/
npm run package             # ng build + electron-builder (.deb y AppImage, salida en release/)
npm run e2e:package         # empaqueta y lanza la e2e contra release/linux-unpacked/subsync
```

- `npm run motor` abre `electron/lab/index.html`, con los botones «Botón sobre el vídeo», «Abrir vídeo», «Reproducir o pausar» e «Ir a 00:30». Las comprobaciones M-1 a M-3 se hacen a mano con esa ventana. **Por documentar** el orden exacto de los pasos.
- `npm run e2e` ejecuta las cuatro de `tests/e2e/` (motor, pantalla, reproductor y subtítulos) con `playwright.config.ts` de la raíz. Las de motor y pantalla necesitan una pantalla real; la de 1080p se omite si la pantalla es menor. Necesita `tests/fixtures/generated/prueba.mkv`.
- `npm run package` usa `electron-builder.yml`. En Linux genera `release/subsync_0.0.0_amd64.deb` y `release/SubSync-0.0.0.AppImage`, este último sin `libindicator3` ni `libappindicator3` (`scripts/appimage-tools.mjs`, T-31). Antes de empaquetar, `scripts/check-libmpv.mjs` (`beforePack`) se detiene si falta la libmpv del sistema de destino, sus licencias o un MANIFEST sin GPL. Probado pidiendo Windows y macOS sin tenerla. Ese archivo no define firma ni notarización en Linux.
- `npm run e2e:package` espera `release/linux-unpacked/subsync`, que genera `npm run package`. Por defecto **no comprueba el sandbox**: Playwright lanza la app con `--no-sandbox`. Con `SUBSYNC_SANDBOX=1` sí lo usa (`tests/e2e/app.ts`); fuera de VS Code esa carpeta no arranca con sandbox. `pantalla.spec.ts` lo usa siempre. `motor.spec.ts` solo vale en desarrollo: usa el laboratorio, que no existe en la empaquetada (T-11).
- Instalar el `.deb`: `sudo apt install ./release/subsync_0.0.0_amd64.deb`. Después, **desde una terminal que no sea la de VS Code**, `npm run e2e:installed`: prueba `/opt/SubSync/subsync` con sandbox, 1080p y toda la interfaz. Abre ventanas en la pantalla real. Desinstalar: `sudo apt remove subsync`. **NO COMPROBADO:** la instalación real y este comando. Es lo que falta para M-4.

## Windows

### NO VERIFICADO: nadie ha ejecutado estos pasos

Datos del repositorio:

- `electron/paths.ts` busca la biblioteca así: en desarrollo, `vendor/libmpv/win32-x64/libmpv-2.dll`; empaquetada, `resources/libmpv/libmpv-2.dll`. Además, en desarrollo, la variable `SUBSYNC_LIBMPV` puede apuntar a otra compilación.
- `scripts/libmpv/build-windows.sh` compila libmpv LGPL para Windows x64 (MSYS2, CLANG64). `build.sh` sigue siendo solo para Linux (podman o docker, Containerfile de Ubuntu).
- `scripts/libmpv/versions.sh` es común a los tres sistemas; `common.sh`, solo a Windows y macOS. El script de Windows falla si el resultado no es LGPL o si aparece una DLL de terceros no revisada (`specs/licencias.md`).
- `electron-builder.yml` copia `vendor/libmpv/win32-${arch}` a `libmpv` dentro de los recursos y empaqueta con NSIS x64, sin firmar (SmartScreen avisará).
- `.github/workflows/empaquetar.yml` compila y empaqueta el NSIS en `windows-2022`. Solo arranque manual; no se ha lanzado nunca.
- El README de electron-libmpv dice que en Windows el backend es ANGLE/D3D11 (con fallback a WGL) y que `libmpv-2.dll` puede ir junto al ejecutable, en `resources` o en el `PATH`. Requisito de compilación: Visual Studio Build Tools con «Desktop development with C++».

Pasos:

1. Instalar Node y npm, y Visual Studio Build Tools con C++. `electron-libmpv` no trae el `.node` compilado: su `install` es `node-gyp rebuild`. El flujo de GitHub usa `windows-2022`, que trae Visual Studio 2022. `scripts/patch-engine.mjs` sí escribe el parche en cualquier sistema, pero solo recompila en Linux.
2. Obtener `libmpv-2.dll` y colocarlo en `vendor/libmpv/win32-x64/`. Lo compila `scripts/libmpv/build-windows.sh` en la consola CLANG64 de MSYS2, con los paquetes indicados en el script y las versiones de `versions.sh`. Sin ejecutar nunca. Compila con ANGLE (`egl-angle`) y WGL; el módulo usaría WGL, y la GPU necesitaría `WGL_NV_DX_interop2`. Sin medir 1080p.
3. `npm install`.
4. `npm run motor`, que fija `SUBSYNC_LAB=1` sin sintaxis POSIX (`scripts/run-lab.mjs`). Para la app sin el laboratorio, `npm run build:dev` y después `electron .`.
5. `npm run fixtures` usa `make-video.sh`, que es bash. **Por averiguar** cómo ejecutarlo en Windows y si ffmpeg está en el `PATH`.
6. Comprobar M-1 a M-5 (lista abajo).
7. `npm run package -- --win --x64` (NSIS). El flujo de GitHub revisa `release/win-unpacked/resources`, con `libmpv/libmpv-2.dll` y el `.node` desempaquetado. **Por averiguar** la ruta del ejecutable sin instalar para `SUBSYNC_APP`, porque `e2e:package` apunta a una ruta de Linux.

## macOS

### NO VERIFICADO: nadie ha ejecutado estos pasos

Datos del repositorio:

- `electron/paths.ts` busca `libmpv.2.dylib` en `vendor/libmpv/darwin-<arch>/`, y en la app empaquetada en `resources/libmpv/`.
- `electron-builder.yml` copia `vendor/libmpv/darwin-${arch}` y empaqueta como DMG arm64 y x64. Firma ad hoc (`identity: '-'`), sin hardened runtime y sin notarizar. Mínimo macOS 15.0, o el del equipo que compila (`macos-min` en MANIFEST.txt).
- En el flujo de GitHub, el equipo `macos-15` compila arm64 y `macos-15-intel` compila x64. El flujo comprueba `codesign` y que libmpv carga con `ctypes`. Nunca se ha lanzado.
- `scripts/libmpv/build-macos.sh` parchea `meson.build` de mpv para compilar `osdep/utils-mac.c` junto a CoreAudio, porque sin Cocoa no se compila. El vídeo se decodifica con `videotoolbox-copy`. Sin medir 1080p.
- Las carpetas son `vendor/libmpv/darwin-arm64/` y `vendor/libmpv/darwin-x64/`, con el nombre de `process.arch` de Node. El flujo de GitHub tiene un equipo `macos-15-intel` para la de Intel. No se ha comprobado en ninguno de los dos.
- `scripts/libmpv/build-macos.sh` compila libmpv LGPL con Homebrew (`brew install meson ninja pkgconf nasm libass dav1d`) y Xcode Command Line Tools. No se usa el libmpv de Homebrew (`brew install mpv`), porque es GPL. La compilación no usa Cocoa y lleva un parche de una línea en `meson.build`; ver `decisiones.md` (T-25). Sin ejecutar nunca.
- En Intel, Homebrew ya no publica binarios nuevos: las dependencias pueden compilarse desde fuente. Riesgo sin comprobar.

Pasos:

1. Instalar Node, npm, Xcode Command Line Tools y Homebrew.
2. `bash scripts/libmpv/build-macos.sh`. Deja `libmpv.2.dylib` y su MANIFEST en `vendor/libmpv/darwin-arm64/` (o `darwin-x64/`). Sin ejecutar nunca.
3. `npm install`. Igual que en Windows, el parche se escribe, pero no se recompila fuera de Linux. El módulo se compila al instalarse (`node-gyp rebuild`); no trae binario.
4. `npm run motor`, que fija `SUBSYNC_LAB=1` (`scripts/run-lab.mjs`). Para la app sin el laboratorio, `npm run build:dev` y después `electron .`.
5. `npm run fixtures`. **Por averiguar** si `make-video.sh` y ffmpeg funcionan en macOS.
6. Comprobar M-1 a M-5.
7. `npm run package -- --mac --arm64` (o `--x64`) para el DMG. La app sin instalar está en `release/mac-arm64/SubSync.app` (arm64) o `release/mac/SubSync.app` (x64), según el flujo de GitHub. El DMG exige el macOS del equipo que compila (macOS 15 en el flujo). Firma ad hoc sin notarizar: Gatekeeper avisará, y se permite en Privacidad y seguridad.

## Lista de comprobación M-1 a M-5 (Windows y macOS)

Marcar cada punto con la fecha, la versión de Windows o macOS, la GPU y el resultado. Si algo no se puede comprobar, anotarlo.

- [ ] **M-1.** Abrir un MKV con dos audios y subtítulos internos. El vídeo se ve, el botón HTML encima responde y el texto HTML encima responde.
- [ ] **M-2.** Cambiar de audio, buscar una posición, pausar y cambiar la velocidad. Cada acción responde en el vídeo.
- [ ] **M-3.** La lista de pistas internas aparece y distingue las de texto de las de imagen.
- [ ] **M-4.** La versión empaquetada hace lo mismo que la de desarrollo. Anotar la ruta del ejecutable empaquetado.
- [ ] **M-5.** Se ha identificado la licencia de cada binario que se distribuiría, incluida la libmpv de esta plataforma. Ver `specs/licencias.md`: esa parte no está revisada hasta tener una compilación real.

Además, para cumplir el criterio de la entrega 0, anotar si el backend activo es de textura compartida o ha caído a software (`electron-libmpv` lo informa en `initialize()`). Si cae a software, el motor no cumple.
