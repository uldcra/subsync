# Entrega 5: dos pistas e internas

## Alcance

Dos pistas visibles a la vez, pistas incluidas en el vídeo y recuerdo de cada vídeo. Cubre RF-13, RF-14, RF-15, RF-18 y RF-64. Las dos pistas se editan por separado con el editor de la entrega 3.

## Decisiones de interfaz

- Dos pistas visibles como máximo, una arriba y otra abajo. Elegir una posición ocupada intercambia las dos. La misma pista no puede ocupar dos posiciones (RF-14, RF-15).
- Cada pista tiene su color, y el mismo color aparece en el vídeo, en el editor y en la línea de tiempo (RF-16).
- Las pistas incluidas en el vídeo aparecen en el panel «Audio y subtítulos…» con la etiqueta «Incluida en el vídeo».
- Las de texto se pueden ver, corregir y exportar con «Exportar como…», que no sobrescribe nada. No tienen «Guardar».
- Las de imagen aparecen con «Imagen, no editable» y no se pueden seleccionar para editar.
- Si un archivo externo falta al reabrir un vídeo, el panel muestra «No se encuentra el archivo» y ofrece «Localizar…».
- El vídeo se reconoce por su identidad, no por su ruta (RF-64), y se recuperan sus pistas externas, posición, color y audio (RF-18).

## Tareas y comprobación

Comprobado a mano en Linux, en desarrollo. Las filas con e2e se comprueban en `tests/e2e/subtitulos.spec.ts`; el resto de pruebas automáticas, incluidas las unitarias, sigue pendiente.

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-13 | Listar pistas internas; texto y imagen; exportar una interna (`electron/matroska.ts`, `electron/ipc-subtitles.ts`) | Manual, con `tests/fixtures/generated/prueba.mkv`. e2e: `subtitulos.spec.ts` |
| RF-14 | Dos pistas visibles, sin repetir una pista | Manual. e2e: `subtitulos.spec.ts` |
| RF-15 | Posiciones arriba y abajo con intercambio | Manual. e2e: `subtitulos.spec.ts` |
| RF-18 | Recuperar por vídeo las pistas externas, posición, color y audio; «Localizar…» (`electron/storage.ts`, `electron/video-tracker.ts`) | Manual, reabriendo el vídeo con un SRT movido. e2e: `subtitulos.spec.ts` |
| RF-64 | Identidad por tamaño, duración y huella parcial (`electron/video-id.ts`) | Manual, renombrando el vídeo. Unitaria: PENDIENTE |

Criterio de cierre (de la especificación): se editan dos pistas sin afectarse y se exporta una interna. Comprobado con e2e.

## Estado al 26 de diciembre de 2026

Caso real con dos pistas (SRT EN y ES) de un vídeo de 42:41: error máximo de 0,5 ms frente al cálculo; textos, CRLF y codificación conservados; al reabrir vuelve todo. Las 36 e2e de `subtitulos.spec.ts` pasan en desarrollo, en pantalla virtual.
