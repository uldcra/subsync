// Palabras de una frase y su consulta en un diccionario (RF-60).

/** Texto sin etiquetas `<i>` ni órdenes `{\an8}`. */
export const plainText = (text: string): string =>
  text.replace(/<\/?[A-Za-z][^<>]*>/g, '').replace(/\{\\[^}]*\}/g, '');

export interface WordChunk {
  /** Trozo tal como se ve, con su puntuación. */
  readonly text: string;
  /** La palabra que se consulta, o `null` si el trozo no tiene ninguna. */
  readonly word: string | null;
}

// Solo se recortan los extremos: apóstrofos (también ´ y ’) y guiones interiores se quedan.
const EDGES = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu;

export function splitWords(line: string): WordChunk[] {
  return line
    .split(/\s+/)
    .filter((text) => text !== '')
    .map((text) => ({ text, word: text.replace(EDGES, '') || null }));
}

/** Wikcionario en español o catalán para esos idiomas; para el resto, el inglés, como el diseño. */
export function dictionaryUrl(word: string, language: string | null): string {
  const code = language?.toLowerCase().split(/[-_]/)[0];
  const edition =
    code === 'es' || code === 'spa' ? 'es' : code === 'ca' || code === 'cat' ? 'ca' : 'en';
  // En alemán los sustantivos llevan mayúscula y el diccionario la distingue.
  const entry = code === 'de' ? word : word.toLowerCase();
  return `https://${edition}.wiktionary.org/wiki/${encodeURIComponent(entry.replace(/[´’]/g, "'"))}`;
}
