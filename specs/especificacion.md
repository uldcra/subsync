# SubSync: especificación

Versión 0.1, 26 de diciembre de 2026. Documento vivo: se actualiza cuando acordamos un cambio.

## Objetivo

Abrir un vídeo local, reproducirlo con cero, una o dos pistas de subtítulos y corregir el texto y los tiempos de cada pista por separado. Debe ser cómodo para ver vídeos y para estudiar idiomas.

## Decisiones propuestas, pendientes de confirmar

Se aplican mientras no se diga lo contrario.

| ID | Decisión |
|---|---|
| D-01 | Con el editor abierto, pulsar un subtítulo lo corrige. Con el editor cerrado, pulsar una palabra la consulta. El botón derecho permite corregir en ambos casos. |
| D-02 | «Guardar» sobrescribe el archivo externo. La primera vez que lo hace, crea antes una copia de seguridad del original. |
| D-03 | La primera pista es blanca y la segunda, amarilla, para distinguirlas desde el principio. |
| D-04 | Si un desplazamiento llevaría una frase por debajo de 0, el grupo se mueve junto hasta llegar a 0 y se avisa. |
| D-05 | Entre sesiones solo se conserva el tamaño guardado como predeterminado. |
| D-06 | Licencia de la app sin decidir. Hasta entonces, usar compilaciones LGPL del motor. |
| D-07 | El vídeo original no se modifica nunca. |
| D-08 | La línea de tiempo se hace antes que las dos pistas. |

## Requisitos y criterios de aceptación

### Reproductor

- **RF-01 Abrir vídeo.** Desde el botón, Ctrl/Cmd+O o arrastrando el archivo. Si no se puede abrir, se explica el motivo y la app sigue funcionando.
- **RF-02 Controles.** Reproducir, pausar, barra de progreso y saltos de 5 segundos.
- **RF-03 Volumen.** Ajuste de 0 a 100 y silencio.
- **RF-04 Velocidad.** 0,5×, 0,75×, 1×, 1,25×, 1,5×, 1,75× y 2×. No cambia ningún tiempo de los subtítulos.
- **RF-05 Pantalla completa.** Se entra con botón o tecla F y se sale también con Escape.
- **RF-06 Pista de audio.** Si hay varias, se elige sin perder la posición del vídeo.
- **RF-07 Ventana.** Se adapta a distintos tamaños de escritorio y se maneja entera con teclado, con el foco visible.

### Pistas de subtítulos

- **RF-10 Importar SRT.** Desde el panel de pistas y desde el botón derecho. Cada archivo se añade a la lista sin sustituir a los anteriores y se puede quitar.
- **RF-11 Codificación.** Detecta UTF-8, con y sin BOM, y Windows-1252. Un archivo en Windows-1252 muestra bien tildes y eñes. Si hay duda, se puede elegir a mano.
- **RF-12 Conservación.** Importar y guardar sin cambios mantiene textos, tiempos, saltos de línea y etiquetas como `<i>`. Si hay bloques mal formados, se avisa de cuántos y no se descartan en silencio.
- **RF-13 Pistas internas.** Se listan las incluidas en el vídeo. Las de texto se pueden ver, corregir y exportar. Las de imagen se marcan como «Imagen, no editable».
- **RF-14 Visibles.** Ninguna, una o dos a la vez. La misma pista no puede ocupar dos posiciones. Se pueden ocultar todas con un botón.
- **RF-15 Posición.** Una arriba y otra abajo. Elegir una posición ocupada intercambia las dos. Con una sola pista, puede ir arriba o abajo.
- **RF-16 Color.** Cada pista tiene su color, elegido entre cuadros, y es el mismo en vídeo, editor y línea de tiempo. El texto lleva fondo semitransparente.
- **RF-17 Tamaño.** De 0,6× a 2×, en pasos de 0,1, para ambas pistas a la vez. Se puede guardar como predeterminado y restablecer. Sin valor guardado, o si no es válido, se usa 1×.
- **RF-18 Recordar por vídeo.** Al reabrir un vídeo se recuperan sus pistas externas, posición, color y audio. Si falta un archivo, se avisa y se puede localizar.

### Editor

- **RF-20 Panel.** Se muestra y se oculta; oculto, el vídeo ocupa su espacio.
- **RF-21 Pista editada.** Se elige con pestañas. Los cambios afectan solo a esa pista.
- **RF-22 Lista.** Número, inicio, texto y, debajo, la frase que coincide en la otra pista. La seleccionada se despliega con inicio, final y texto editables.
- **RF-23 Selección.** Elegir una frase en la lista lleva el vídeo a su inicio.
- **RF-24 Búsqueda.** Filtra por el texto de cualquiera de las dos pistas visibles.
- **RF-25 Deshacer y rehacer.** Historial independiente por pista, incluidos los cambios de texto.
- **RF-26 Validación.** El inicio nunca es negativo y el final siempre es posterior al inicio. Los solapes se avisan, no se bloquean.

### Desfases

- **RF-30 Ajustes.** −1 s, −0,1 s, +0,1 s y +1 s.
- **RF-31 Alcances.** Solo esta, esta y las siguientes, o toda la pista. Por defecto, esta y las siguientes. «Siguientes» son las que empezaban a la vez o después antes del movimiento.
- **RF-32 Conservación.** Se mueven inicio y final, y se mantienen las duraciones y la separación entre las frases movidas. La otra pista no cambia, salvo lo que dice RF-37.
- **RF-33 Orden.** Tras mover, la lista se ordena por inicio y se renumera.
- **RF-34 Empieza ahora.** Lleva el inicio de la frase elegida a la posición actual del vídeo, con el alcance activo.
- **RF-35 Dos puntos.** La primera frase queda fija y los inicios de las demás se escalan en proporción. Cada frase conserva su duración. Corrige desfases que crecen.
- **RF-36 Convertir velocidad.** Reescala los inicios y los finales de la pista; las duraciones también cambian. Casos: 25 → 23,976, 23,976 → 25, 25 → 24 y 24 → 25 fps. 23,976 es 24000/1001. El factor es los fps de origen entre los fps de destino. Diálogo con vista previa de la última frase. Un solo paso de deshacer. Si hay frases que empiezan tras el final del vídeo, se avisa de ellas y no se borran.
- **RF-37 Las dos pistas.** Un conmutador activa el modo de dos pistas. Está desactivado al abrir un vídeo y no se guarda. Con él activo, los desplazamientos, «Empieza ahora», arrastrar un bloque y convertir la velocidad también se aplican a la otra pista visible. No cambia su texto ni sus extremos. El alcance en la otra pista sigue al elegido. «Toda la pista»: todas sus frases. «Esta y las siguientes»: desde su frase emparejada o, sin pareja, las que empiezan a la vez o después. «Solo esta»: solo su pareja, si la tiene. «Dos puntos»: la misma transformación, con el punto fijo de la pista editada. El límite a 0 es conjunto. Un deshacer o rehacer actúa en las dos pistas, salvo que la otra se haya editado después por separado.

Criterios de aceptación:

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| CA-31a | Inicios en 10, 15 y 20 s | Se mueve la segunda +1 s con «esta y las siguientes» | 10, 16 y 21 s |
| CA-31b | Inicios en 10, 15 y 20 s | Se mueve la segunda +1 s con «solo esta» | 10, 16 y 20 s |
| CA-31c | Inicios en 10, 15 y 20 s | Se mueve cualquiera +1 s con «toda la pista» | 11, 16 y 21 s |
| CA-32 | Inicios en 0,4 y 3 s | Se mueve la pista −1 s | 0 y 2,6 s, con aviso |
| CA-33 | Inicios en 10, 15 y 20 s | Se mueve la primera +7 s con «solo esta» | El orden pasa a 15, 17 y 20 s, renumerado |
| CA-35 | Inicios en 10, 20 y 30 s | Con «dos puntos», la segunda pasa a 21 s | 10, 21 y 32 s |
| CA-36 | Inicios en 10, 20 y 30 s | Se convierte de 25 a 23,976 fps | 10,427, 20,854 y 31,281 s |
| CA-37 | Dos pistas visibles, conmutador activo | Se mueve una frase +1 s y luego se deshace una vez | Se mueven las dos pistas y el deshacer devuelve las dos |

### Línea de tiempo

- **RF-40 Vista.** Escala, posición de reproducción, una fila por pista visible y bloque seleccionado destacado.
- **RF-41 Arrastrar un bloque.** Respeta el alcance activo y marca antes qué bloques se moverán. Un arrastre completo es un solo paso de deshacer.
- **RF-42 Arrastrar un extremo.** Cambia solo ese límite de esa frase.
- **RF-43 Zoom.** Con botones y Ctrl/Cmd + rueda, con desplazamiento horizontal.
- **RF-44 Alternativa sin ratón.** Todo lo que se consigue arrastrando se puede hacer con botones o teclado.

### Guardar

- **RF-50 Guardar.** Actualiza el archivo externo de la pista editada, según D-02. Si falla, el archivo anterior queda intacto.
- **RF-51 Guardar como…** Crea otro archivo y no toca el original. En las pistas internas se llama «Exportar como…» y no hay «Guardar».
- **RF-52 Cambios sin guardar.** Se indican en cada pista. Al cerrar la app, cambiar de vídeo o quitar una pista, se pregunta: guardar, descartar o cancelar.
- **RF-53 Recuperación.** Tras un cierre inesperado, se ofrece recuperar los cambios pendientes.

### Vocabulario

- **RF-60 Consultar.** Pulsar una palabra pausa el vídeo, la guarda y muestra su frase con un enlace a un diccionario externo. Se avisa de que necesita conexión. «Seguir viendo» reanuda.
- **RF-61 Historial.** Palabra, frase, vídeo, momento y fecha. Se filtra por este vídeo o por todos.
- **RF-62 Volver.** Desde una palabra se va a su momento; si es de otro vídeo, se abre.
- **RF-63 Borrar.** Una entrada, las de este vídeo o todo, con confirmación en los borrados múltiples.
- **RF-64 Identificar vídeos.** Un vídeo se reconoce aunque cambie de nombre o carpeta, por su tamaño, duración y una huella parcial del contenido.
- **RF-65 Datos locales.** El historial y las preferencias se guardan solo en el equipo. La app explica dónde y qué pasa si se borran.

### Menú contextual y atajos

- **RF-70 Botón derecho.** Corregir, audio y subtítulos, importar, ocultar, editor, vocabulario y velocidad. Solo muestra lo que se puede hacer en ese momento.
- **RF-71 Atajos.** Visibles desde un botón. No actúan mientras se escribe en un campo.

| Acción | Windows y Linux | macOS |
|---|---|---|
| Abrir vídeo | Ctrl+O | Cmd+O |
| Reproducir o pausar | Espacio | Espacio |
| Retroceder o avanzar | ← / → | ← / → |
| Tamaño del texto | + / − | + / − |
| Pantalla completa | F | F |
| Guardar | Ctrl+S | Cmd+S |
| Guardar como | Ctrl+Mayús+S | Cmd+Mayús+S |
| Deshacer | Ctrl+Z | Cmd+Z |
| Rehacer | Ctrl+Mayús+Z | Cmd+Mayús+Z |

## Diseño

Referencia: carpeta `template/`. Interfaz oscura y gris, con el vídeo como protagonista. Solo las pistas llevan color.

| Uso | Valor |
|---|---|
| Fondo de la app | `#17191c` |
| Barras | `#202327` |
| Panel lateral y su cabecera | `#1c1f23` y `#262a2f` |
| Línea de tiempo | `#121417` |
| Ventanas flotantes | `#2b2f35` |
| Texto principal y secundario | `#eceef1` y `#b4bac3` |
| Colores de pista | `#ffffff`, `#f5d547`, `#7fdcf0`, `#9be08a`, `#ffb38a` |
| Tipografías | IBM Plex Sans e IBM Plex Mono, incluidas en la app |

Pantallas que faltan por diseñar: inicio sin vídeo, cambios sin guardar, recuperación, errores y pista de imagen. Se proponen dentro de la entrega que las necesite, con el mismo estilo.

## Entregas

| N.º | Entrega | Requisitos | Terminada cuando |
|---|---|---|---|
| 0 | Prueba del motor | Ninguno completo | Un MKV con dos audios se ve en una app empaquetada con HTML encima, y hay pasos para probar los tres sistemas |
| 1 | Reproductor | RF-01 a RF-07 | Se ve un vídeo de principio a fin con todos los controles |
| 2 | Una pista SRT | RF-10 a RF-12, RF-14 a RF-17, RF-70 | Se importa, se ve y se ajusta. La lógica de ida y vuelta pasa sus pruebas. RF-14 y RF-15, para una pista |
| 3 | Editor y desfases | RF-20 a RF-35, RF-50 a RF-53, RF-71 | Se cumplen los criterios CA. **Primera versión útil** |
| 4 | Línea de tiempo | RF-40 a RF-44 | Se corrige un desfase completo arrastrando |
| 5 | Dos pistas e internas | RF-13, RF-14, RF-15, RF-18, RF-64 | Se editan dos pistas sin afectarse y se exporta una interna |
| 6 | Vocabulario | RF-60 a RF-63, RF-65 | Se consulta una palabra y se vuelve a su momento |
| 7 | Cierre | Todos | Instaladores en los tres sistemas, accesibilidad y licencias revisadas |

Cada entrega amplía el menú contextual y los atajos con lo que incorpora.

## Fuera de la primera versión

Forma de onda, VTT y ASS, reconocimiento de subtítulos de imagen, incrustar subtítulos en una copia del vídeo, traducción integrada, diccionarios sin conexión, repaso de vocabulario y atajos personalizables.
