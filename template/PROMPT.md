# Prompt para Claude Code: SubSync

Abre Claude Code en la raíz del proyecto, donde están `specs/` y `template/`, y pega desde aquí.

---

Vamos a construir **SubSync**, una aplicación de escritorio para Windows, macOS y Linux: un reproductor de vídeo con dos pistas de subtítulos y un editor para corregir desfases. Trabajamos con spec-driven development.

## Lee primero

1. `specs/especificacion.md`: requisitos con identificador, criterios de aceptación y entregas. Es la referencia del proyecto. Si algo del código o del diseño la contradice, manda la especificación.
2. `template/capturas/`: cómo se ven las cinco pantallas.
3. `template/fuente/SubSync.dc.html`: la maqueta interactiva, con medidas, colores, textos y estados. Las otras cuatro son la misma pantalla en otro estado inicial.

Si en `template/` hay más maquetas, revísalas y dime en qué se diferencian antes de mezclar ideas.

## Cómo usar la plantilla

- Reproduce su aspecto, distribución, textos e interacciones con componentes Angular propios.
- No copies su formato: `x-dc`, `sc-for`, `sc-if`, `{{ }}` y `support.js` son de la herramienta de diseño y no funcionan en la app.
- El vídeo es un dibujo y los subtítulos son de ejemplo. Abrir, importar, guardar, audio, volumen, pantalla completa y atajos están simulados. **Que algo aparezca en la maqueta no significa que esté hecho.**
- Su función `shift` sirve como punto de partida para mover subtítulos, pero pásala a milisegundos enteros y cúbrela con pruebas.

## Tecnología

- Electron, Angular y TypeScript estricto. Consulta las versiones estables actuales y comprueba que son compatibles entre sí antes de fijarlas.
- Motor candidato: **libmpv integrado en Electron** mediante texturas compartidas. Evalúa `electron-libmpv` y `electron-mpv-video` leyendo su documentación actual. No uses `mpv.js`, que depende de los plugins Pepper.
- El motor va detrás de una interfaz propia, `PlayerEngine`, para poder cambiarlo sin tocar la interfaz de usuario.
- La lógica de subtítulos (leer, escribir, desplazar, ordenar, deshacer) va en un módulo TypeScript puro, sin Angular ni Electron.

Organización de partida; si propones otra, explica por qué:

```text
specs/        especificación, decisiones y un documento por entrega
template/     diseño de referencia, solo lectura
electron/     proceso principal, preload y motor
src/          aplicación Angular
core/         lógica de subtítulos, sin dependencias de interfaz
tests/        pruebas y archivos de ejemplo
```

## Reglas de Electron

- `contextIsolation: true`, `nodeIntegration: false` y `sandbox: true`. Si el motor obliga a relajar alguna, para y explícame el riesgo antes.
- El preload expone solo funciones concretas y tipadas, nunca `ipcRenderer` entero. El proceso principal valida lo que recibe.
- El acceso a archivos vive en el proceso principal, y solo a archivos que el usuario haya elegido o que la app recuerde por ello.
- Define una política de seguridad de contenido. Los enlaces externos se abren en el navegador del sistema, y solo si son `https`.

## Reglas de código

- Identificadores en inglés y comentarios en español. Textos de la interfaz en español.
- Tiempos internos en milisegundos enteros.
- Pruebas automáticas para toda la lógica de `core/`. Cada criterio de aceptación comprobable lleva una prueba que cita su identificador.
- Las listas y la línea de tiempo deben ir fluidas con 1.500 frases.

## Método para cada entrega

1. Escribe `specs/entregas/N-nombre.md` con alcance, requisitos que cubre, tareas y cómo se comprobará.
2. Implementa solo ese alcance.
3. Ejecuta las pruebas y arranca la app para comprobarla.
4. Actualiza la especificación si hemos acordado algún cambio, y anota las decisiones técnicas en `specs/decisiones.md`.
5. Termina con: qué está implementado, cómo lo pruebo yo, qué has comprobado de verdad y en qué sistema, y qué queda pendiente.

Pregúntame solo cuando una duda cambie el resultado y no la resuelva la especificación. En lo demás, elige, anótalo y sigue. No hagas `commit` ni `push` sin que te lo pida.

## Empieza ahora: entregas 0 y 1

**Entrega 0, prueba del motor.** Haz una app Electron mínima que abra un MKV con dos audios y dos subtítulos internos, y comprueba:

- El vídeo se ve con un botón y un texto HTML encima, y ambos responden.
- Se puede cambiar de audio, buscar una posición, pausar y variar la velocidad.
- Se obtiene la lista de pistas internas, distinguiendo las de texto de las de imagen.
- Funciona también empaquetada, no solo en desarrollo.
- Qué licencia tiene cada binario que se distribuiría. Prefiere compilaciones LGPL de libmpv y FFmpeg.

Genera el vídeo de prueba con FFmpeg. Comprueba el sistema en el que estás y deja escritos los pasos para probar los otros dos; no los des por válidos sin haberlos ejecutado.

Si el motor no cumple, **para** y preséntame las alternativas con sus límites. Si cumple, documenta el resultado y continúa con la entrega 1 sin esperar.

**Entrega 1, reproductor.** Implementa la ventana real con el diseño de la plantilla y los requisitos RF-01 a RF-07. Los botones de funciones que aún no existen no se muestran.

Al terminar la entrega 1, para y enséñame el resultado antes de seguir con la 2.
