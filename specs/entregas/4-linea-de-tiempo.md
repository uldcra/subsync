# Entrega 4: línea de tiempo

## Alcance

Una línea de tiempo bajo el vídeo para ver y corregir las frases de las pistas visibles arrastrando. Cubre RF-40 a RF-44. Se apoya en las reglas de desfase y de deshacer de la entrega 3.

## Decisiones de interfaz

- Una fila por pista visible. El bloque seleccionado va destacado y la posición de reproducción se ve como cabezal.
- Zoom con los botones «Acercar la línea de tiempo» y «Alejar la línea de tiempo», y con Ctrl/Cmd + rueda. El desplazamiento horizontal se hace con la barra de la línea.
- Arrastrar un bloque respeta el alcance activo (RF-31). Mientras se arrastra, se marcan los bloques que se moverán. El selector «Qué mover» muestra el alcance.
- Arrastrar un extremo cambia solo ese límite de esa frase.
- Un arrastre completo es un solo paso de deshacer (`subtitle-store.ts`, `beginGesture` y `endGesture`). Escape cancela el arrastre y vuelve al estado previo.
- La línea de tiempo dibuja solo el intervalo visible, más un margen, y la frase seleccionada y la del tabulador. El resto no se pinta (`timeline.ts`, `range`).
- Alternativa sin ratón (RF-44): los ajustes de desfase y «Empieza ahora». Con el foco en un bloque, las flechas, Inicio y Fin pasan de un bloque a otro.

## Tareas y comprobación

Comprobado a mano en Linux, en desarrollo. Las filas con e2e se comprueban en `tests/e2e/subtitulos.spec.ts`; el resto de pruebas automáticas, incluidas las unitarias, sigue pendiente.

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-40 | Escala, cabezal, una fila por pista visible, bloque destacado (`timeline.ts`, `timeline.html`) | Manual. Automática: PENDIENTE |
| RF-41 | Arrastre de bloque con alcance y marcado previo; un solo paso de deshacer | Manual. Un arrastre, un deshacer. e2e: `subtitulos.spec.ts` |
| RF-42 | Arrastre de un extremo que cambia solo ese límite | Manual. e2e: `subtitulos.spec.ts` |
| RF-43 | Zoom con botones y Ctrl/Cmd + rueda; desplazamiento horizontal con la barra | Manual. e2e: `subtitulos.spec.ts` |
| RF-44 | Lo que se hace arrastrando se puede hacer con botones o teclado | Manual, con el mismo desfase hecho sin ratón. Automática: PENDIENTE |

Criterio de cierre (de la especificación): se corrige un desfase completo arrastrando. Comprobado con e2e.

## Estado al 26 de diciembre de 2026

Fallo corregido en `src/app/timeline.ts`: al cambiar el tamaño de la ventana, la línea de tiempo saltaba a otro punto. Limitación: a 800×560 con el editor abierto, la línea queda bajo los controles y hay que desplazarse. La prueba RF-43 del cambio de tamaño falla con el código anterior y pasa con el arreglo.
