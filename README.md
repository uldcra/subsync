# SubSync

Reproductor de vídeo de escritorio con dos pistas de subtítulos y editor de desfases. Es una app Electron con una interfaz Angular, y el vídeo se reproduce con libmpv.

Objetivo de la especificación: abrir un vídeo local, reproducirlo sin pistas, con una o con dos, y corregir el texto y los tiempos de cada pista por separado. Ver [especificación](specs/especificacion.md).

## Estado

El proyecto va por entregas (carpeta `specs/entregas/`):

Estado al 26 de diciembre de 2026 (Ubuntu 26.04, KDE Wayland):

- **Entrega 0, prueba del motor: en curso.** M-1, M-2 y M-3 están comprobados en Linux. M-4 (empaquetada) funciona en las pruebas e2e, pero **no cumple** el criterio de la entrega 0: en Ubuntu 24.04 o posterior el AppImage corre sin el sandbox de Chromium. La solución elegida es el `.deb`, con perfil de AppArmor, pero aún no se ha instalado para comprobarlo. M-5 está comprobado en Linux, y también 1080p sin pérdidas. Windows y macOS tienen scripts y un flujo de GitHub, sin compilar ni ejecutar. Ver [pruebas-motor](specs/pruebas-motor.md).
- **Entregas 1 a 6: implementadas y comprobadas a mano en Linux, en desarrollo.** Son el reproductor, una pista SRT, el editor y desfases, la línea de tiempo, dos pistas con las internas del vídeo, y el vocabulario. Hay 57 e2e: 51 de `subtitulos.spec.ts` y `reproductor.spec.ts` pasan en pantalla virtual, y las mismas 51 pasan contra `release/linux-unpacked/subsync` con sandbox. Las 4 de `motor.spec.ts` y las 2 de `pantalla.spec.ts` pasan en pantalla real, porque en la virtual el vídeo sale negro. Cada tabla de `specs/entregas/` dice qué requisitos cubren. Las pruebas unitarias son una tarea extra para el final, cuando la app esté probada del todo: las que ya existían no se han vuelto a ejecutar, y las nuevas no se han escrito.
- **Entrega 7, cierre: en curso.** Hay un caso real de 42:41 comprobado (ver [entrega 7](specs/entregas/7-cierre.md)). Quedan pendientes Windows, macOS, sus instaladores, la licencia de la app, la prueba con lector de pantalla y el problema del sandbox (falta probar el `.deb` instalado).

Cada entrega y lo que comprueba está en `specs/entregas/`.

## Requisitos

- **Linux x64**, la única plataforma con libmpv compilado en `vendor/libmpv/linux-x64/`. Los scripts de Windows y macOS existen, pero no se han probado.
- **Node.js.** La versión mínima no está fijada en `package.json`. `scripts/build-electron.mjs` compila para `node24`. **Por confirmar.**
- **npm 11.21.3** (`packageManager` de `package.json`).
- **podman o docker**, sin root, solo para `npm run build:libmpv`.
- **ffmpeg** en el `PATH`, solo para `npm run fixtures`.

## Puesta en marcha

1. Clonar el repositorio y entrar en la carpeta.
2. Instalar dependencias:

   ```bash
   npm install
   ```

   El `postinstall` ejecuta `scripts/patch-engine.mjs`, que aplica un parche a `electron-libmpv` y lo recompila en Linux.

3. Obtener libmpv, solo si falta `vendor/libmpv/linux-x64/`:

   ```bash
   npm run build:libmpv
   ```

4. Generar el vídeo de prueba (necesita ffmpeg):

   ```bash
   npm run fixtures
   ```

5. Arrancar:

   ```bash
   npm start            # la app
   npm run motor        # el laboratorio de la entrega 0
   ```

### Sandbox en Ubuntu 24.04 o posterior

Ubuntu 24.04 o posterior restringe los espacios de nombres de usuario sin privilegios (`kernel.apparmor_restrict_unprivileged_userns=1`). Desde dónde se arranca cambia el resultado:

- **Terminal del sistema (fuera de VS Code):** `npm start`, `electron .` y `release/linux-unpacked/subsync` no arrancan: «The SUID sandbox helper binary was found, but is not configured correctly». El AppImage sí arranca, pero su lanzador AppRun añade `--no-sandbox`, así que corre sin el sandbox de Chromium.
- **Terminal de VS Code (instalado como snap):** `npm start` y `release/linux-unpacked/subsync` arrancan con sandbox. El AppImage no arranca por FUSE.

Por eso el motor no cumple M-4 todavía. La salida elegida es un paquete `.deb`, que instala un perfil de AppArmor con permiso `userns` para `/opt/SubSync/subsync`. Comprobado: `apparmor_parser` lo acepta y `apt-get install -s` resuelve las dependencias (pide glibc 2.38 o posterior). **Pendiente:** instalarlo de verdad y ver que arranca fuera de VS Code.

```bash
sudo apt install ./release/subsync_0.0.0_amd64.deb   # instalar
npm run e2e:installed                                 # comprobarlo, fuera de VS Code
sudo apt remove subsync                               # desinstalar
```

Se generan los dos formatos, `.deb` y AppImage. El AppImage conserva su limitación: en Ubuntu 24.04 o posterior corre con `--no-sandbox`, así que en esas versiones se recomienda el `.deb`.

Para Windows y macOS hay scripts de compilación de libmpv, un instalador NSIS (Windows, sin firmar) y DMG (macOS arm64 y x64, con firma ad hoc), y un flujo de GitHub que los genera a mano. Nada de eso se ha compilado ni ejecutado: ver [pruebas-motor](specs/pruebas-motor.md) y [licencias](specs/licencias.md).

## Comandos

Todos están en `package.json`.

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias y ejecuta `postinstall` (`scripts/patch-engine.mjs`). |
| `npm start` | `build:dev` y después `electron .`. |
| `npm run motor` | `scripts/run-lab.mjs`: `build:electron` y después `electron .` con `SUBSYNC_LAB=1` (laboratorio de la entrega 0). No usa sintaxis POSIX, así que sirve también en Windows y macOS. |
| `npm run build` | `ng build` y después `build:electron`. |
| `npm run build:dev` | `ng build --configuration development` y después `build:electron`. |
| `npm run build:electron` | `scripts/build-electron.mjs`: empaqueta `electron/main.ts` y `electron/preload.ts` en `dist-electron/`. |
| `npm run build:libmpv` | `scripts/libmpv/build.sh`: compila libmpv LGPL en un contenedor y deja el resultado en `vendor/libmpv/linux-x64/`. |
| `bash scripts/libmpv/build-windows.sh` | Compila libmpv LGPL para Windows x64 en la consola CLANG64 de MSYS2, en `vendor/libmpv/win32-x64/`. Sin probar. |
| `bash scripts/libmpv/build-macos.sh` | Compila libmpv LGPL para el macOS del equipo (Homebrew), en `vendor/libmpv/darwin-<arm64 o x64>/`. Sin probar. |
| `npm run fixtures` | `tests/fixtures/make-video.sh`: genera el vídeo y los subtítulos de prueba (necesita ffmpeg). |
| `npm run typecheck` | `tsc -p electron/tsconfig.json`. |
| `npm test` | `typecheck`, después `vitest run -c vitest.node.config.ts` (pruebas de `tests/unit/`) y `ng test --watch=false` (pruebas de `src/app/`). |
| `npm run e2e` | `build` y después `playwright test`, con `playwright.config.ts` (`tests/e2e/`). |
| `npm run package` | `build` y después `electron-builder` con `electron-builder.yml`. En Linux genera `release/subsync_0.0.0_amd64.deb` y `release/SubSync-0.0.0.AppImage`, este último sin bibliotecas GPL 3 (`scripts/appimage-tools.mjs`). Antes se detiene si falta la libmpv del sistema de destino o no es LGPL (`scripts/check-libmpv.mjs`). |
| `npm run e2e:package` | `package` y después `playwright test reproductor subtitulos` contra `release/linux-unpacked/subsync`. |
| `npm run e2e:installed` | Pruebas de pantalla, reproductor y subtítulos contra el `.deb` instalado (`/opt/SubSync/subsync`), con sandbox. Fuera de la terminal de VS Code. Sin ejecutar todavía. |
| `npm run ng` | Ejecuta la CLI de Angular (`ng`). |

## Estructura

| Carpeta | Contenido |
|---|---|
| `core/` | Lógica sin Electron ni Angular: atajos (`shortcuts.ts`), tiempos (`time.ts`), pistas de texto o de imagen (`tracks.ts`), SRT (`srt.ts`), codificaciones (`encoding.ts`), desfases (`cues.ts`), deshacer (`history.ts`) y palabras del vocabulario (`words.ts`). |
| `shared/` | Lo que comparten el proceso principal y la interfaz: contrato del reproductor (`player.ts`), subtítulos y vocabulario (`subtitles.ts`), API expuesta a la página (`bridge.ts`) y validación de los datos que llegan (`validate.ts`). |
| `electron/` | Proceso principal (`main.ts`), preload (`preload.ts`), protocolo (`protocol.ts`), IPC (`ipc.ts`, `ipc-subtitles.ts`, `ipc-library.ts`), archivos de subtítulos (`subtitle-files.ts`), escritura atómica (`atomic-write.ts`), extractor Matroska (`ebml.ts`, `matroska.ts`), identidad de vídeos (`video-id.ts`), datos de la app (`storage.ts`, `vocabulary.ts`, `json-store.ts`) y rutas (`paths.ts`). `engine/` tiene el motor libmpv. `lab/` es el laboratorio de la entrega 0. |
| `src/app/` | Interfaz Angular: componentes como `player-controls.ts`, `timeline.ts`, `editor-panel.ts`, `tracks-panel.ts`, `vocabulary-panel.ts` y `context-menu.ts`, con su estado en `player-store.ts`, `subtitle-store.ts` y `vocabulary-store.ts`. |
| `tests/` | `unit/` (pruebas de lógica con Vitest), `e2e/` (Playwright sobre la app real) y `fixtures/` (vídeo y subtítulos de prueba). |
| `specs/` | Especificación, entregas, decisiones, pruebas del motor y licencias. |
| `template/` | Maqueta estática de la interfaz (`subsync.html`) y su fuente (`fuente/`). |
| `scripts/` | Compilación de Electron (`build-electron.mjs`), parche de `electron-libmpv` (`patch-engine.mjs`), laboratorio (`run-lab.mjs`), comprobación antes de empaquetar (`check-libmpv.mjs`), toolset del AppImage sin GPL (`appimage-tools.mjs`) y compilación de libmpv (`libmpv/`: Linux, Windows y macOS, con las versiones comunes de `versions.sh`). |
| `licenses/` | Avisos y licencias que van en el paquete y no están en ninguna dependencia instalada. |
| `.github/` | `workflows/empaquetar.yml`: instaladores de Windows y macOS. Solo se lanza a mano desde Actions. |
| `vendor/` | Binarios de libmpv por plataforma. No se versiona. |

Las carpetas `dist/`, `dist-electron/` y `release/` son salidas de compilación y tampoco se versionan.

## Documentos

- [Especificación](specs/especificacion.md): objetivo, decisiones y requisitos.
- [Entrega 0: prueba del motor](specs/entregas/0-prueba-motor.md)
- [Entrega 1: reproductor](specs/entregas/1-reproductor.md)
- [Entrega 2: una pista SRT](specs/entregas/2-una-pista.md)
- [Entrega 3: editor y desfases](specs/entregas/3-editor.md)
- [Entrega 4: línea de tiempo](specs/entregas/4-linea-de-tiempo.md)
- [Entrega 5: dos pistas e internas](specs/entregas/5-dos-pistas.md)
- [Entrega 6: vocabulario](specs/entregas/6-vocabulario.md)
- [Entrega 7: cierre](specs/entregas/7-cierre.md)
- [Decisiones](specs/decisiones.md)
- [Pruebas del motor](specs/pruebas-motor.md): resultados, cómo repetirlo y listas para Windows y macOS.
- [Licencias](specs/licencias.md): versiones y licencias de lo que se distribuiría.
