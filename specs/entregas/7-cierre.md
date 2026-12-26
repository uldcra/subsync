# Entrega 7: cierre

## Alcance

Cerrar la primera versión: instaladores en los tres sistemas, accesibilidad y licencias revisadas (`especificacion.md`). Cubre todos los requisitos. Hoy solo hay comprobaciones en Linux.

## Comprobado (26 de diciembre de 2026, Ubuntu 26.04, KDE Wayland)

| Qué | Resultado |
|---|---|
| e2e en desarrollo | 51 de 51: 39 de `subtitulos.spec.ts` y 12 de `reproductor.spec.ts`, en pantalla virtual |
| e2e del motor | 4 de 4 de `motor.spec.ts` y 2 de 2 de `pantalla.spec.ts`, en pantalla real (en la virtual el vídeo sale negro) |
| e2e contra la empaquetada | Las mismas 51 pasan contra `release/linux-unpacked/subsync` con el sandbox activo (`SUBSYNC_SANDBOX=1`), desde la terminal de VS Code. También las 2 de `pantalla.spec.ts`. Las de `motor.spec.ts` solo valen en desarrollo |
| 1080p | En pantalla completa, 1920×1080, contra la empaquetada: 300 fotogramas pintados en 10,00 s, 0 descartados y un control HTML encima que responde (`pantalla.spec.ts`). A mano, también sin pérdidas: H.264 a 60 fps, HEVC de 10 bits y AV1 de 10 bits a 23,976 fps |
| Licencias en Linux | Inventario completo y textos dentro del paquete (`licencias.md`). FFmpeg recompilado sin tres archivos GPL que `--disable-gpl` no quitaba |
| AppImage sin GPL 3 | Sin `libindicator3` ni `libappindicator3` (T-31). Contenido extraído, con sandbox desde VS Code: 51 de 51 y 2 de 2 de `pantalla.spec.ts` (301 fotogramas en 10,03 s, 0 descartados). El archivo, con `APPIMAGE_EXTRACT_AND_RUN=1` y `--no-sandbox`: 12 de 12 de `reproductor.spec.ts`, en pantalla virtual. Sin abrirlo con FUSE fuera de VS Code |
| Accesibilidad | Revisión con teclado, árbol de accesibilidad, contraste, zoom al 200 % y colores forzados. Ver «Accesibilidad» |
| Empaquetado en Linux | `npm run package` genera `release/subsync_0.0.0_amd64.deb` y `release/SubSync-0.0.0.AppImage`, este último sin bibliotecas GPL 3. El `.deb` lleva el perfil de AppArmor: `apparmor_parser` lo acepta y `apt-get install -s` resuelve las dependencias |
| Empaquetado sin libmpv | `beforePack` (`scripts/check-libmpv.mjs`) se detiene al pedir Windows y macOS sin su libmpv, licencias o MANIFEST |
| Fallo corregido | Línea de tiempo: al cambiar el tamaño de la ventana saltaba a otro punto (`src/app/timeline.ts`) |

Caso real: episodio de 42:41 (576×320, 23,976 fps), SRT EN de 702 frases y ES de 649, hechos para 25 fps, en Windows-1252. Con «Las dos pistas» y «De 25 a 23,976 fps»: error máximo de 0,5 ms frente al cálculo, textos, CRLF y codificación conservados, copia del original idéntica, un deshacer y un rehacer en las dos pistas, y al reabrir vuelve todo. Con el editor abierto, en pantalla real: 242 fotogramas presentados en 10 s y 0 descartados.

## Pendiente

- **M-4 (empaquetada):** falta instalar el `.deb` y pasar `npm run e2e:installed` desde una terminal que no sea la de VS Code. Ver el problema abierto.
- **M-5:** en Linux se conoce la licencia de cada binario (`licencias.md`), y los dos formatos se distribuyen sin bibliotecas GPL 3. Windows y macOS, sin revisar.
- **Windows y macOS:** scripts de libmpv, instaladores (NSIS sin firmar, DMG con firma ad hoc) y un flujo de GitHub manual. Nada se ha compilado ni ejecutado, y el flujo no se ha lanzado nunca. Hacen falta esos equipos y comprobar cada paso.
- **Licencia de la app** (D-06) y **código fuente LGPL:** sin decidir.
- **Accesibilidad:** falta probarla con un lector de pantalla real y decidir las propuestas de «Accesibilidad».
- **Pruebas unitarias:** tarea extra para el final, cuando la app esté probada del todo. Las existentes no se han vuelto a ejecutar, y las nuevas no se han escrito.

Limitaciones: a 800×560 con el editor abierto, la línea de tiempo queda bajo los controles. Al guardar un SRT sin línea en blanco final, se añade una.

## Accesibilidad

Revisión del 26 de diciembre de 2026 en la app real, además de AXE. No se ha usado ningún lector de pantalla real.

Corregido:

- El foco ya no se pierde al agotar «Deshacer», «Rehacer» o el zoom, al cerrar un aviso ni al abrir el menú desde una ventana.
- El menú contextual se abre con Mayús+F10 o la tecla de menú en cualquier zona, salvo en campos y listas.
- Una ventana flotante se cierra si tapa el subtítulo que recibe el foco.
- `F`, `+` y `−` se pueden desactivar en «Atajos» (WCAG 2.1.4). Vienen activadas y la elección se guarda.
- Contraste del foco y de los bloques de la línea de tiempo, colores forzados, idioma de los textos y altura del panel de vocabulario al 200 %.

Propuestas sin decidir:

- **Ampliar la interfaz (WCAG 1.4.4):** no hay menú ni atajo de zoom. A 800×560 y 200 % el vídeo queda en unos 20 px, así que también hay que revisar la disposición.
- En pantalla completa, «Vocabulario» y «Editor» quedan pulsados sin mostrar su panel.
- Al cerrar la ficha con Escape, el foco va a la zona principal y no a la palabra.
- Si la palabra con foco desaparece al reproducir, el foco se pierde.
- La lista «Frases» se recorre con flechas y no lo dice.

Con un lector real hay que mirar sobre todo si la barra de posición se lee cada segundo mientras se reproduce.

## Problema abierto: sandbox

Ubuntu 24.04 o posterior restringe los espacios de nombres de usuario. Fuera de VS Code, el AppImage arranca sin sandbox de Chromium (`--no-sandbox`), y `npm start` y la carpeta empaquetada no arrancan. Desde VS Code (snap), `npm start` y la carpeta sí arrancan con sandbox, pero el AppImage no arranca por FUSE.

La salida elegida es un `.deb`, que instala un perfil de AppArmor para `/opt/SubSync/subsync`. Está generado y comprobado con `apparmor_parser` y `apt-get install -s`, pero **no instalado**: M-4 sigue sin cumplir hasta probarlo. El AppImage conserva `--no-sandbox`. Ver [pruebas-motor](../pruebas-motor.md).

## Criterio de cierre (de la especificación)

Instaladores en los tres sistemas, accesibilidad y licencias revisadas. **No cumplido todavía.**
