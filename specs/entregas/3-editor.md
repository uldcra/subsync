# Entrega 3: editor y desfases

## Alcance

Editar el texto y los tiempos de una pista, deshacer, guardar y corregir desfases con los alcances de RF-31. Cubre RF-20 a RF-35, RF-50 a RF-53 y RF-71. Es la primera versión útil. La línea de tiempo (entrega 4) y la segunda pista (entrega 5) no están.

## Decisiones de interfaz

- El editor se muestra y se oculta. Oculto, el vídeo ocupa su espacio (RF-20).
- Pestañas para elegir la pista editada. Los cambios afectan solo a esa pista (RF-21).
- Cada frase muestra número, inicio, texto y, debajo, la frase que coincide en la otra pista. La seleccionada se despliega con inicio, final y texto editables (RF-22).
- La búsqueda filtra por el texto de la pista editada y de las visibles (RF-24).
- Los alcances del desfase son «Solo esta», «Esta y las siguientes» y «Toda la pista». Por defecto, «Esta y las siguientes» (RF-31).
- Los ajustes son −1 s, −0,1 s, +0,1 s y +1 s. «Empieza ahora» lleva la frase elegida a la posición del vídeo.
- «Dos puntos» fija la primera frase y escala el resto (RF-35).
- Los solapes se avisan con «Se solapa» y no se bloquean (RF-26).
- Con cambios sin guardar, cada pista lo indica. Al cerrar, cambiar de vídeo o quitar una pista se pregunta: guardar, descartar o cancelar (RF-52).
- «Guardar» sobrescribe el archivo externo; «Guardar como…» crea otro y no toca el original (RF-50, RF-51). El detalle de la copia de seguridad está en `specs/decisiones.md` (T-14).
- Tras un cierre inesperado se ofrece «Recuperar cambios» (RF-53).

## Tareas y comprobación

Comprobado a mano en Linux, en desarrollo. Las filas con e2e se comprueban en `tests/e2e/subtitulos.spec.ts`; el resto de pruebas automáticas, incluidas las unitarias, sigue pendiente.

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-20 | Mostrar y ocultar el panel; el vídeo ocupa el espacio libre (`editor-panel.ts`) | Manual. Automática: PENDIENTE |
| RF-21 | Pestañas por pista; cambios aislados | Manual. Automática: PENDIENTE |
| RF-22 | Lista con frase emparejada y fila desplegable editable (`editor-panel.html`) | Manual. Automática: PENDIENTE |
| RF-23 | Elegir una frase lleva el vídeo a su inicio | Manual. Automática: PENDIENTE |
| RF-24 | Búsqueda en las pistas visibles | Manual. Automática: PENDIENTE |
| RF-25 | Historial independiente por pista, también del texto (`core/history.ts`) | Manual. Automática: PENDIENTE |
| RF-26 | Inicio nunca negativo, final posterior al inicio, solapes avisados | Manual. Unitaria: PENDIENTE |
| RF-30, RF-31 | Ajustes y alcances (`core/cues.ts`) | CA-31a, CA-31b y CA-31c. e2e: `subtitulos.spec.ts` |
| RF-32 | Se mueven inicio y final; duraciones y separaciones se conservan; la otra pista no cambia | Manual. Unitaria: PENDIENTE |
| RF-33 | Orden por inicio y renumeración | CA-33. e2e: `subtitulos.spec.ts` |
| RF-34 | «Empieza ahora» con el alcance activo | Manual. Automática: PENDIENTE |
| RF-35 | «Dos puntos» con escala proporcional | CA-35. e2e: `subtitulos.spec.ts` |
| RF-36 | «Convertir velocidad…» con vista previa y aviso de frases tras el final (`core/cues.ts`, `speed-dialog.ts`) | CA-36 y caso real. e2e: `subtitulos.spec.ts` |
| RF-37 | «Las dos pistas», con límite a 0 conjunto y deshacer enlazado (`core/cues.ts`, `subtitle-store.ts`) | CA-37 y caso real. e2e: `subtitulos.spec.ts` |
| RF-32 (límite a 0) | Si un desplazamiento llevaría una frase por debajo de 0, el grupo se mueve hasta 0 y se avisa (D-04) | CA-32. e2e: `subtitulos.spec.ts` |
| RF-50, RF-51 | Guardar con escritura atómica; Guardar como… (`electron/subtitle-files.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-52 | Indicador de cambios y diálogo al cerrar o cambiar (`unsaved-dialog.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-53 | Recuperación tras cierre inesperado (`recovery-dialog.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-71 | Atajos de guardar, deshacer y rehacer; no actúan al escribir en un campo | Manual. Automática: PENDIENTE |

Criterios de aceptación (de la especificación):

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| CA-31a | Inicios en 10, 15 y 20 s | Se mueve la segunda +1 s con «esta y las siguientes» | 10, 16 y 21 s |
| CA-31b | Inicios en 10, 15 y 20 s | Se mueve la segunda +1 s con «solo esta» | 10, 16 y 20 s |
| CA-31c | Inicios en 10, 15 y 20 s | Se mueve cualquiera +1 s con «toda la pista» | 11, 16 y 21 s |
| CA-32 | Inicios en 0,4 y 3 s | Se mueve la pista −1 s | 0 y 2,6 s, con aviso |
| CA-33 | Inicios en 10, 15 y 20 s | Se mueve la primera +7 s con «solo esta» | El orden pasa a 15, 17 y 20 s, renumerado |
| CA-35 | Inicios en 10, 20 y 30 s | Con «dos puntos», la segunda pasa a 21 s | 10, 21 y 32 s |

Criterio de cierre (de la especificación): se cumplen los criterios CA. Comprobado con e2e.

## Estado al 26 de diciembre de 2026

Caso real con «Las dos pistas» y «De 25 a 23,976 fps» (SRT EN de 702 frases y ES de 649, hechos para 25 fps): error máximo de 0,5 ms frente al cálculo; textos, CRLF y codificación conservados; copia del original idéntica; un deshacer y rehacer en las dos pistas; al reabrir vuelve todo. Las 36 e2e de `subtitulos.spec.ts` pasan en desarrollo, en pantalla virtual.
