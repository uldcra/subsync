# SubSync

Reproductor de vídeo de escritorio con dos pistas de subtítulos y editor de desfases. Es una app Electron con una interfaz Angular, y el vídeo se reproduce con libmpv.

Objetivo de la especificación: abrir un vídeo local, reproducirlo sin pistas, con una o con dos, y corregir el texto y los tiempos de cada pista por separado. Ver [especificación](specs/especificacion.md).

## Estado

El proyecto va por entregas (carpeta `specs/entregas/`):

- **Entrega 0, prueba del motor: en curso.** Hay código del motor en `electron/engine/` y un laboratorio (`npm run motor`). Los resultados de M-1 a M-5 en Linux están sin registrar en [pruebas-motor](specs/pruebas-motor.md). Windows y macOS no se han probado.
- **Entregas 1 a 6: implementadas y comprobadas a mano en Linux, en desarrollo.** Son el reproductor, una pista SRT, el editor y desfases, la línea de tiempo, dos pistas con las internas del vídeo, y el vocabulario. Las pruebas automáticas de las entregas 2 a 6 están pendientes. Las e2e del motor y del reproductor pasan en desarrollo (15 de 15, 26 de diciembre de 2026). Las unitarias que ya existían no se han vuelto a ejecutar.
- **Entrega 7, cierre: pendiente.** Windows, macOS y el empaquetado para los tres sistemas están pendientes.

Cada entrega y lo que comprueba está en `specs/entregas/`.

## Requisitos

- **Linux x64**, la única plataforma con libmpv compilado en `vendor/libmpv/linux-x64/`.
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

Para Windows y macOS, ver [pruebas-motor](specs/pruebas-motor.md): los pasos no están verificados.

## Comandos

Todos están en `package.json`.

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias y ejecuta `postinstall` (`scripts/patch-engine.mjs`). |
| `npm start` | `build:dev` y después `electron .`. |
| `npm run motor` | `build:electron` y después `SUBSYNC_LAB=1 electron .` (laboratorio de la entrega 0). La sintaxis `VAR=valor` es de POSIX. |
| `npm run build` | `ng build` y después `build:electron`. |
| `npm run build:dev` | `ng build --configuration development` y después `build:electron`. |
| `npm run build:electron` | `scripts/build-electron.mjs`: empaqueta `electron/main.ts` y `electron/preload.ts` en `dist-electron/`. |
| `npm run build:libmpv` | `scripts/libmpv/build.sh`: compila libmpv LGPL en un contenedor y deja el resultado en `vendor/libmpv/linux-x64/`. |
| `npm run fixtures` | `tests/fixtures/make-video.sh`: genera el vídeo y los subtítulos de prueba (necesita ffmpeg). |
| `npm run typecheck` | `tsc -p electron/tsconfig.json`. |
| `npm test` | `typecheck`, después `vitest run -c vitest.node.config.ts` (pruebas de `tests/unit/`) y `ng test --watch=false` (pruebas de `src/app/`). |
| `npm run e2e` | `build` y después `playwright test`, con `playwright.config.ts` (`tests/e2e/`). |
| `npm run package` | `build` y después `electron-builder` con `electron-builder.yml`. |
| `npm run e2e:package` | `package` y después `playwright test reproductor` contra `release/linux-unpacked/subsync`. |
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
| `scripts/` | Compilación de Electron (`build-electron.mjs`), parche de `electron-libmpv` (`patch-engine.mjs`) y compilación de libmpv (`libmpv/`). |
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
- [Decisiones](specs/decisiones.md)
- [Pruebas del motor](specs/pruebas-motor.md): resultados, cómo repetirlo y listas para Windows y macOS.
- [Licencias](specs/licencias.md): versiones y licencias de lo que se distribuiría.
