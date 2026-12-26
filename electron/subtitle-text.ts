// Deja el texto de un bloque de subtítulos como el de un SRT.

/** Sin líneas en blanco: en SRT separan una frase de la siguiente. */
export function tidyText(text: string): string {
  return text
    .replaceAll('\0', '')
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

// Un bloque ASS de Matroska: ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text.
const ASS_FIELDS_BEFORE_TEXT = 8;

export function assText(block: string): string {
  let start = 0;
  for (let field = 0; field < ASS_FIELDS_BEFORE_TEXT; field++) {
    const comma = block.indexOf(',', start);
    if (comma < 0) return '';
    start = comma + 1;
  }

  let drawing = false;
  let text = '';
  // Los trozos impares son las órdenes entre llaves.
  block
    .slice(start)
    .split(/\{([^}]*)\}/)
    .forEach((part, index) => {
      if (index % 2) {
        for (const [, level] of part.matchAll(/\\p(\d+)/g)) drawing = Number(level) > 0;
      } else if (!drawing) {
        // Lo que va en modo dibujo son coordenadas, no texto.
        text += part;
      }
    });

  return tidyText(text.replaceAll('\\N', '\n').replace(/\\[nh]/g, ' '));
}
