# Entrega 7: cierre

## Alcance

Cerrar la primera versión: instaladores en los tres sistemas, accesibilidad y licencias revisadas (`especificacion.md`). Cubre todos los requisitos. Hoy solo hay comprobaciones en Linux.

## Comprobado (26 de diciembre de 2026, Ubuntu 26.04, KDE Wayland)

| Qué | Resultado |
|---|---|
| e2e en desarrollo | 47 de 47: 36 de `subtitulos.spec.ts` y 11 de `reproductor.spec.ts`, en pantalla virtual |
| e2e del motor | 4 de 4 de `motor.spec.ts`, en pantalla real (en la virtual el vídeo sale negro) |
| e2e contra la empaquetada | Las mismas 47 pasan contra `release/linux-unpacked/subsync` (`SUBSYNC_APP`), en pantalla virtual. No comprueban el sandbox: Playwright añade `--no-sandbox`. Las del motor solo valen en desarrollo |
| Empaquetado en Linux | `npm run package` genera `release/subsync_0.0.0_amd64.deb` y `release/SubSync-0.0.0.AppImage`. El `.deb` lleva el perfil de AppArmor: `apparmor_parser` lo acepta y `apt-get install -s` resuelve las dependencias |
| Empaquetado sin libmpv | `beforePack` (`scripts/check-libmpv.mjs`) se detiene al pedir Windows y macOS sin su libmpv, licencias o MANIFEST |
| Fallo corregido | Línea de tiempo: al cambiar el tamaño de la ventana saltaba a otro punto (`src/app/timeline.ts`) |

Caso real: episodio de 42:41 (576×320, 23,976 fps), SRT EN de 702 frases y ES de 649, hechos para 25 fps, en Windows-1252. Con «Las dos pistas» y «De 25 a 23,976 fps»: error máximo de 0,5 ms frente al cálculo, textos, CRLF y codificación conservados, copia del original idéntica, un deshacer y un rehacer en las dos pistas, y al reabrir vuelve todo. Con el editor abierto, en pantalla real: 242 fotogramas presentados en 10 s y 0 descartados.

## Pendiente

- **M-4 (empaquetada):** no cumple por el sandbox. Falta instalar el `.deb` y comprobar que arranca fuera de VS Code. Ver el problema abierto.
- **M-5:** falta identificar la licencia de cada binario que se distribuiría (`licencias.md`).
- **Windows y macOS:** scripts de libmpv, instaladores (NSIS sin firmar, DMG con firma ad hoc) y un flujo de GitHub manual. Nada se ha compilado ni ejecutado, y el flujo no se ha lanzado nunca. Hacen falta esos equipos y comprobar cada paso.
- **Licencia de la app** (D-06) y **código fuente LGPL:** sin decidir.
- **1080p:** sin comprobar.
- **Accesibilidad:** AXE pasa en las e2e con el editor, el vocabulario, el menú, las pistas y los diálogos abiertos. Falta una revisión manual, por ejemplo con lector de pantalla.
- **Pruebas unitarias:** tarea extra para el final, cuando la app esté probada del todo. Las existentes no se han vuelto a ejecutar, y las nuevas no se han escrito.

Limitaciones: a 800×560 con el editor abierto, la línea de tiempo queda bajo los controles. Al guardar un SRT sin línea en blanco final, se añade una.

## Problema abierto: sandbox

Ubuntu 24.04 o posterior restringe los espacios de nombres de usuario. Fuera de VS Code, el AppImage arranca sin sandbox de Chromium (`--no-sandbox`), y `npm start` y la carpeta empaquetada no arrancan. Desde VS Code (snap), `npm start` y la carpeta sí arrancan con sandbox, pero el AppImage no arranca por FUSE.

La salida elegida es un `.deb`, que instala un perfil de AppArmor para `/opt/SubSync/subsync`. Está generado y comprobado con `apparmor_parser` y `apt-get install -s`, pero **no instalado**: M-4 sigue sin cumplir hasta probarlo. El AppImage conserva `--no-sandbox`. Ver [pruebas-motor](../pruebas-motor.md).

## Criterio de cierre (de la especificación)

Instaladores en los tres sistemas, accesibilidad y licencias revisadas. **No cumplido todavía.**
