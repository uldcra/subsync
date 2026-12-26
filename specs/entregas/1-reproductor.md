# Entrega 1: reproductor

## Alcance

La ventana real con el diseño de `template/`, para abrir y ver un vídeo. Cubre RF-01 a RF-07. Las funciones de entregas posteriores no se muestran.

## Decisiones de interfaz

- «Pistas» abre el panel de la maqueta solo con la sección «Audio». Los subtítulos llegan en las entregas 2 y 5.
- El icono de volumen es el botón de silencio.
- Inicio sin vídeo, carga, error y zona de soltar no están en la maqueta: siguen su estilo.
- En pantalla completa los controles se ocultan tras 3 s sin actividad, salvo que estén en uso, el vídeo esté en pausa o haya un panel abierto.
- La ayuda de atajos solo enumera los que ya funcionan.

## Tareas y comprobación

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-01 | Botón, Ctrl/Cmd+O, arrastrar y errores explicados | e2e con vídeo válido, archivo ausente, no vídeo y solo audio |
| RF-02 | Reproducir, pausar, barra y saltos de 5 s | e2e y pruebas del motor |
| RF-03 | Volumen de 0 a 100 y silencio | e2e y pruebas del motor |
| RF-04 | Siete velocidades | e2e y pruebas del motor |
| RF-05 | Botón, F y Escape | e2e |
| RF-06 | Elegir audio sin perder la posición | e2e |
| RF-07 | De 800×560 en adelante, todo con teclado y foco visible | e2e, axe y revisión manual |

Las pruebas están en `tests/unit/`, `src/app/**/*.spec.ts` y `tests/e2e/reproductor.spec.ts`. La e2e se ejecuta también sobre la app empaquetada.

## Estado al 26 de diciembre de 2026

`reproductor.spec.ts`: 11 de 11 pasan en desarrollo, en pantalla virtual. Con el editor abierto, en pantalla real, con un vídeo de 42:41 (576×320, 23,976 fps): 242 fotogramas presentados en 10 s y 0 descartados. La tanda de 47 e2e también pasa contra la app empaquetada (`release/linux-unpacked/subsync`).
