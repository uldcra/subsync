# Entrega 2: una pista SRT

## Alcance

Importar un SRT, verlo sobre el vídeo y ajustar su color, posición y tamaño. Cubre RF-10 a RF-12, RF-14 a RF-17 y RF-70. De RF-14 y RF-15 solo se hace la parte de una pista; la segunda llega en la entrega 5. El editor (entrega 3) y la línea de tiempo (entrega 4) no están.

## Decisiones de interfaz

- Importar está en el panel de pistas y en el menú contextual (RF-70). Cada archivo se añade a la lista y se puede quitar.
- Con una sola pista puede ir arriba o abajo. Si la otra posición está ocupada, se ofrece «Intercambiar arriba y abajo».
- Colores de `TRACK_COLORS` (`shared/subtitles.ts`), en cuadros. El texto lleva fondo semitransparente.
- El tamaño es común a las dos pistas. «Guardar como predeterminado» se cambia a «Es el predeterminado» cuando coincide con el guardado.
- Si la codificación es dudosa, aparece «Revisa la codificación: tildes y eñes» y se puede elegir a mano.
- Los bloques mal formados no se descartan: se avisa de cuántos hay y se conservan al guardar.

## Tareas y comprobación

Comprobado a mano en Linux, en desarrollo. Las filas con e2e se comprueban en `tests/e2e/subtitulos.spec.ts`; el resto de pruebas automáticas, incluidas las unitarias, sigue pendiente.

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-10 | Importar desde el panel de pistas y el menú contextual; quitar una pista (`tracks-panel.ts`, `subtitle-store.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-11 | Detección UTF-8, UTF-8 con BOM y Windows-1252; elección manual (`core/encoding.ts`) | Manual con archivos en Windows-1252. e2e: `subtitulos.spec.ts`. Unitaria: PENDIENTE |
| RF-12 | Lectura y escritura que conserva textos, tiempos, saltos y etiquetas; bloques malos contados (`core/srt.ts`) | Manual. Ida y vuelta unitaria: PENDIENTE |
| RF-14 | Mostrar u ocultar la pista; botón para ocultar todas (`subtitle-overlay.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-15 | Posición arriba o abajo; intercambio si está ocupada (una pista) | Manual. e2e: `subtitulos.spec.ts` |
| RF-16 | Color por pista, igual en vídeo y en el resto de la app | Manual. e2e: `subtitulos.spec.ts` |
| RF-17 | Tamaño de 0,6× a 2×, en pasos de 0,1; guardar, restablecer; 1× si no hay valor válido | Manual, con un valor guardado no válido. e2e: `subtitulos.spec.ts` |
| RF-70 | Menú contextual con importar, ocultar y tamaño (`context-menu.ts`) | Manual. Automática: PENDIENTE |

Criterio de cierre (de la especificación): se importa, se ve y se ajusta una pista. La lógica de ida y vuelta del SRT pasa sus pruebas, que todavía no existen.

## Estado al 26 de diciembre de 2026

Caso real (dos pistas, ver entrega 3): SRT EN de 702 frases y ES de 649, Windows-1252, con CRLF. Al guardar se conservan textos, CRLF y codificación. Las 36 e2e de `subtitulos.spec.ts` pasan en desarrollo, en pantalla virtual.
