# Entrega 6: vocabulario

## Alcance

Consultar una palabra mientras se ve el vídeo, guardarla en un historial y volver después a su momento. Cubre RF-60 a RF-63 y RF-65. El repaso y los diccionarios sin conexión están fuera de la primera versión.

## Decisiones de interfaz

- Pulsar una palabra con el editor cerrado pausa el vídeo, guarda la palabra y muestra una tarjeta con su frase (RF-60). Se usa «Ver vocabulario» para abrir el historial.
- La tarjeta enlaza a Wiktionary (`core/words.ts`). Se abre en el navegador y dice que necesita conexión a internet. «Seguir viendo» reanuda el vídeo.
- El historial muestra palabra, frase, vídeo, momento y fecha. Se filtra con «Qué palabras ver»: este vídeo o todos (RF-61).
- Desde una entrada se vuelve a su momento. Si es de otro vídeo, se abre (RF-62). Si no se encuentra el vídeo de una entrada, la app lo dice y pide abrirlo con «Abrir vídeo», que lo reconoce aunque haya cambiado de nombre o de carpeta.
- Borrar tiene tres opciones: una entrada, las de este vídeo («Borrar las de este vídeo») o todo («Borrar todo»). Un borrado múltiple pide confirmación con un segundo pulso («Pulsa otra vez para confirmar») y muestra cuántas se borrarán. No es un diálogo aparte (RF-63).
- El panel dice que el vocabulario «Solo se guarda en este equipo, en la carpeta de datos de SubSync» (RF-65). Los datos van en `userData/datos` (ver `specs/decisiones.md`, T-19).

## Tareas y comprobación

Comprobado a mano en Linux, en desarrollo. Las filas con e2e se comprueban en `tests/e2e/subtitulos.spec.ts`; el resto de pruebas automáticas, incluidas las unitarias, sigue pendiente.

| Requisito | Tarea | Cómo se comprueba |
|---|---|---|
| RF-60 | Pausar, guardar la palabra y mostrar la tarjeta; enlace y aviso de conexión; «Seguir viendo» (`word-card.ts`, `vocabulary-store.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-61 | Historial con palabra, frase, vídeo, momento y fecha; filtro por vídeo o todos (`vocabulary-panel.ts`) | Manual. e2e: `subtitulos.spec.ts` |
| RF-62 | Volver a su momento, abriendo el vídeo si hace falta | Manual, con una palabra de otro vídeo. e2e: `subtitulos.spec.ts` |
| RF-63 | Borrado de una, de este vídeo o de todo; confirmación en los múltiples | Manual. e2e: `subtitulos.spec.ts` |
| RF-65 | Datos en `electron/vocabulary.ts` y `electron/storage.ts`; la app indica dónde están | Manual, con el texto del panel. e2e: `subtitulos.spec.ts` |

Criterio de cierre (de la especificación): se consulta una palabra y se vuelve a su momento. Comprobado con e2e.

## Estado al 26 de diciembre de 2026

Las e2e de vocabulario de `subtitulos.spec.ts` pasan en desarrollo y contra `release/linux-unpacked/subsync`, en pantalla virtual. El navegador se simula: no se ha abierto el diccionario real.
