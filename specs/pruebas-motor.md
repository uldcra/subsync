# Pruebas del motor

Cómo se comprueba la entrega 0 (`specs/entregas/0-prueba-motor.md`) y dónde están sus resultados. Las comprobaciones M-1 a M-5 vienen de esa entrega.

## Resultados en Linux

| ID | Comprobación | Resultado |
|---|---|---|
| M-1 | Un MKV con dos audios y subtítulos internos se ve con un botón y un texto HTML encima, y ambos responden | CORRECTA, 2026-12-26, KDE Wayland. 150 fotogramas pintados en 5,00 s, 0 descartados, backend `egl-dmabuf` (textura compartida). Prueba M-1 de `tests/e2e/motor.spec.ts`: el lienzo tiene imagen, el texto y el botón están encima y el botón responde |
| M-2 | Se cambia de audio, se busca una posición, se pausa y se varía la velocidad | CORRECTA, 2026-12-26, KDE Wayland. Velocidad medida 2,00×. Prueba M-2 de `tests/e2e/motor.spec.ts`: cambio de audio con la posición seguida, salto a 00:30, pausa estable y velocidad 2× frente al reloj |
| M-3 | Se obtiene la lista de pistas internas, distinguiendo texto de imagen | CORRECTA, 2026-12-26, KDE Wayland. Prueba M-3 de `tests/e2e/motor.spec.ts`: audios `eng` y `spa`; subtítulos `spa` y `eng` como texto y `fre` como imagen |
| M-4 | Funciona empaquetada | NO CUMPLE, 2026-12-26, Ubuntu 26.04, KDE Wayland. Las 47 e2e de desarrollo (reproductor y subtítulos, pantalla virtual) pasan también contra `release/linux-unpacked/subsync`, pero en Ubuntu 24.04 o posterior el AppImage corre sin sandbox de Chromium (AppRun añade `--no-sandbox`). Fuera de VS Code, `release/linux-unpacked/subsync` no arranca por el SUID sandbox. Ver «Problema abierto: sandbox» |
| M-5 | Se conoce la licencia de cada binario que se distribuiría | PENDIENTE DE COMPLETAR |

Prueba de aislamiento (`tests/e2e/motor.spec.ts`, fuera de M-1 a M-5): CORRECTA, 2026-12-26, KDE Wayland. La página no tiene `require` ni `process`, el puente solo expone funciones y `platform` como texto, no hay `--no-sandbox`, el proceso de la página tiene filtro seccomp activo (`Seccomp: 2`) y `contextIsolation`, `nodeIntegration` y `sandbox` valen `true`, `false` y `true`.

Las cuatro pruebas de `tests/e2e/motor.spec.ts` pasaron el 2026-12-26 (4 de 4), en pantalla real. La prueba de M-1 no comprueba la resolución, así que el criterio de 1080p sigue sin confirmar. Sin comprobar: 1080p.

Criterio de «el motor cumple» (entrega 0): 1080p por textura compartida sin fotogramas perdidos con el HTML encima respondiendo; M-2 y M-3 funcionan; la versión empaquetada hace lo mismo. Si solo funciona el renderizado por software, o hace falta relajar `contextIsolation`, `nodeIntegration` o `sandbox`, el motor no cumple.

### Problema abierto: sandbox

En Ubuntu 24.04 o posterior, AppArmor restringe los espacios de nombres de usuario sin privilegios (`kernel.apparmor_restrict_unprivileged_userns=1`):

- Fuera de VS Code, el AppImage arranca, pero AppRun añade `--no-sandbox`. `release/linux-unpacked/subsync` y `electron .` (y `npm start`) no arrancan: «The SUID sandbox helper binary was found, but is not configured correctly».
- Desde la terminal de VS Code (snap), `npm start` y la carpeta arrancan con sandbox. El AppImage no arranca por FUSE.

Por eso M-4 no cumple el criterio de la entrega 0, que exige no relajar el sandbox. La salida no está decidida. Una opción es un paquete `.deb`, cuya instalación añade un perfil de AppArmor (plantilla de electron-builder); pide un correo de contacto y una web en `package.json`.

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
npm run motor               # compila Electron y abre el laboratorio (SUBSYNC_LAB=1)
npm run e2e                 # ng build + playwright test sobre tests/e2e/
npm run package             # ng build + electron-builder (AppImage, salida en release/)
npm run e2e:package         # empaqueta y lanza la e2e contra release/linux-unpacked/subsync
```

- `npm run motor` abre `electron/lab/index.html`, con los botones «Botón sobre el vídeo», «Abrir vídeo», «Reproducir o pausar» e «Ir a 00:30». Las comprobaciones M-1 a M-3 se hacen a mano con esa ventana. **Por documentar** el orden exacto de los pasos.
- `npm run e2e` ejecuta las tres de `tests/e2e/` (motor, reproductor y subtítulos) con `playwright.config.ts` de la raíz. La del motor necesita una pantalla real. Necesita `tests/fixtures/generated/prueba.mkv`.
- `npm run package` usa `electron-builder.yml`. Ese archivo no define firma ni notarización. Linux genera AppImage.
- `npm run e2e:package` espera `release/linux-unpacked/subsync`. Comprobado el 2026-12-26: tras `npm run package` esa carpeta existe, y las 47 e2e de desarrollo pasan contra ella (`SUBSYNC_APP`). Las pruebas del motor (`motor.spec.ts`) no se han pasado contra la empaquetada.

## Windows

### NO VERIFICADO: nadie ha ejecutado estos pasos

Datos del repositorio:

- `electron/paths.ts` busca la biblioteca así: en desarrollo, `vendor/libmpv/win32-x64/libmpv-2.dll`; empaquetada, `resources/libmpv/libmpv-2.dll`. Además, en desarrollo, la variable `SUBSYNC_LIBMPV` puede apuntar a otra compilación.
- `scripts/libmpv/` solo compila para Linux (`build.sh` usa podman o docker y el Containerfile es Ubuntu).
- `electron-builder.yml` copia `vendor/libmpv/win32-${arch}` a `libmpv` dentro de los recursos y empaqueta con NSIS.
- El README de electron-libmpv dice que en Windows el backend es ANGLE/D3D11 (con fallback a WGL) y que `libmpv-2.dll` puede ir junto al ejecutable, en `resources` o en el `PATH`. Requisito de compilación: Visual Studio Build Tools con «Desktop development with C++».

Pasos:

1. Instalar Node y npm, y las herramientas de compilación de C++ si el addon no llega ya compilado. **Por averiguar** si `electron-libmpv` trae el `.node` precompilado para Windows. `scripts/patch-engine.mjs` sí escribe el parche en cualquier sistema, pero solo recompila en Linux.
2. Obtener `libmpv-2.dll` y colocarlo en `vendor/libmpv/win32-x64/`. **Por averiguar** de dónde obtenerlo y con qué licencia. El README de electron-libmpv nombra fuentes de binarios, pero no se recomienda ninguna en concreto hasta revisar su licencia (ver `specs/licencias.md`, sin elegir).
3. `npm install`.
4. `npm run build:dev` y después `electron .`. **Por averiguar** cómo fijar `SUBSYNC_LAB=1` en cmd o PowerShell: `npm run motor` usa la sintaxis `VAR=valor` de POSIX.
5. `npm run fixtures` usa `make-video.sh`, que es bash. **Por averiguar** cómo ejecutarlo en Windows y si ffmpeg está en el `PATH`.
6. Comprobar M-1 a M-5 (lista abajo).
7. `npm run package` (NSIS). **Por averiguar** la ruta de la app sin instalar para `SUBSYNC_APP`, porque `e2e:package` apunta a una ruta de Linux.

## macOS

### NO VERIFICADO: nadie ha ejecutado estos pasos

Datos del repositorio:

- `electron/paths.ts` busca `libmpv.2.dylib` en `vendor/libmpv/darwin-<arch>/`, y en la app empaquetada en `resources/libmpv/`.
- `electron-builder.yml` copia `vendor/libmpv/darwin-${arch}` y empaqueta como DMG. No define firma ni notarización.
- Solo existe `vendor/libmpv/darwin-arm64/` como nombre esperado. **Por averiguar** cómo se resuelve `process.arch` en Macs Intel (`darwin-x64`) y si se soporta.
- El README de electron-libmpv dice: macOS 11.0+, Xcode Command Line Tools para compilar, backend CGL + IOSurface, y que `libmpv.2.dylib` puede ir en `Frameworks` o `Resources`. Cita Homebrew (`brew install mpv`) como fuente de libmpv. **Por averiguar** si ese libmpv es LGPL, porque la app necesita una compilación sin GPL.

Pasos:

1. Instalar Node, npm y Xcode Command Line Tools.
2. Colocar `libmpv.2.dylib` en `vendor/libmpv/darwin-arm64/`. **Por averiguar** la fuente y la licencia.
3. `npm install`. Igual que en Windows, el parche se escribe, pero no se recompila fuera de Linux. **Por averiguar** si el addon llega compilado para macOS.
4. `npm run build:dev` y `electron .`. Para el laboratorio, **por averiguar** la forma de fijar `SUBSYNC_LAB=1`.
5. `npm run fixtures`. **Por averiguar** si `make-video.sh` y ffmpeg funcionan en macOS.
6. Comprobar M-1 a M-5.
7. `npm run package` (DMG). **Por averiguar** la ruta de la app sin instalar.

## Lista de comprobación M-1 a M-5 (Windows y macOS)

Marcar cada punto con la fecha, la versión de Windows o macOS, la GPU y el resultado. Si algo no se puede comprobar, anotarlo.

- [ ] **M-1.** Abrir un MKV con dos audios y subtítulos internos. El vídeo se ve, el botón HTML encima responde y el texto HTML encima responde.
- [ ] **M-2.** Cambiar de audio, buscar una posición, pausar y cambiar la velocidad. Cada acción responde en el vídeo.
- [ ] **M-3.** La lista de pistas internas aparece y distingue las de texto de las de imagen.
- [ ] **M-4.** La versión empaquetada hace lo mismo que la de desarrollo. Anotar la ruta del ejecutable empaquetado.
- [ ] **M-5.** Se ha identificado la licencia de cada binario que se distribuiría, incluida la libmpv de esta plataforma. Ver `specs/licencias.md`: esa parte está sin elegir.

Además, para cumplir el criterio de la entrega 0, anotar si el backend activo es de textura compartida o ha caído a software (`electron-libmpv` lo informa en `initialize()`). Si cae a software, el motor no cumple.
