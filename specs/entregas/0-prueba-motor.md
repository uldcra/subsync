# Entrega 0: prueba del motor

## Alcance

Una app Electron mínima que demuestra que libmpv se puede integrar con HTML encima, en desarrollo y empaquetada. No completa ningún requisito.

## Qué se comprueba

| ID | Comprobación |
|---|---|
| M-1 | Un MKV con dos audios y subtítulos internos se ve con un botón y un texto HTML encima, y ambos responden |
| M-2 | Se cambia de audio, se busca una posición, se pausa y se varía la velocidad |
| M-3 | Se obtiene la lista de pistas internas, distinguiendo texto de imagen |
| M-4 | Funciona empaquetada |
| M-5 | Se conoce la licencia de cada binario que se distribuiría |

## Criterio de «el motor cumple»

En la máquina de pruebas (Linux), con `contextIsolation: true`, `nodeIntegration: false` y `sandbox: true`:

- 1080p por textura compartida sin fotogramas perdidos, con el HTML encima respondiendo;
- M-2 y M-3 funcionan;
- la versión empaquetada hace lo mismo.

Si solo funciona el renderizado por software, o hace falta relajar el aislamiento, el motor **no cumple** y se paran las entregas.

## Tareas

1. Vídeo de prueba: `tests/fixtures/make-video.sh`.
2. libmpv LGPL: `scripts/libmpv/`.
3. Proceso principal, preload y motor detrás de `PlayerEngine`.
4. Empaquetado.
5. Prueba automática en desarrollo y empaquetada (`tests/e2e/`).
6. Documentos: `specs/pruebas-motor.md`, `specs/licencias.md`, `specs/decisiones.md`.
