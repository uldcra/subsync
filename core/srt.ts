// Lectura y escritura de SRT. Lo que no se entiende se conserva: guardar nunca pierde contenido (RF-12).
import type { Cue, RawBlock, SrtDocument } from '../shared/subtitles';

const TIMING =
  /^[ \t]*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})[ \t]*-->[ \t]*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})(?:[ \t].*)?$/;
const INDEX = /^[ \t]*\d+[ \t]*$/;
const BLANK = /^[ \t]*$/;
/** Un intento de frase con la línea de tiempos estropeada. */
const BROKEN_TIMING = /-->|^[ \t]*\d{1,2}:\d{2}:\d{2}/;
const NEWLINE = /\r\n|\r|\n/;

interface Header {
  readonly startMs: number;
  readonly endMs: number;
  /** Línea en la que empieza el texto. */
  readonly textAt: number;
}

/** Tramo de líneas `[from, to)`. Sin `header` es un bloque mal formado. */
interface Block {
  readonly header: Header | null;
  readonly from: number;
  to: number;
}

const toMs = (hours: string, minutes: string, seconds: string, fraction: string): number =>
  Number(hours) * 3_600_000 +
  Number(minutes) * 60_000 +
  Number(seconds) * 1000 +
  Number(fraction.padEnd(3, '0'));

function headerAt(lines: readonly string[], index: number): Header | null {
  // El número de la frase es opcional.
  const timingAt = INDEX.test(lines[index]) ? index + 1 : index;
  const match = TIMING.exec(lines[timingAt] ?? '');
  if (!match) return null;
  return {
    startMs: toMs(match[1], match[2], match[3], match[4]),
    endMs: toMs(match[5], match[6], match[7], match[8]),
    textAt: timingAt + 1,
  };
}

function splitBlocks(lines: readonly string[]): Block[] {
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    if (BLANK.test(lines[index])) {
      index++;
      continue;
    }
    const header = headerAt(lines, index);
    let end = header ? header.textAt : index + 1;
    // Una cabecera corta el bloque aunque falte la línea en blanco.
    while (end < lines.length && !BLANK.test(lines[end]) && !headerAt(lines, end)) end++;

    const previous = blocks.at(-1);
    const orphan =
      !header &&
      !INDEX.test(lines[index]) &&
      !lines.slice(index, end).some((line) => BROKEN_TIMING.test(line));
    // Texto suelto tras una línea en blanco: es la continuación del bloque anterior.
    if (orphan && previous) previous.to = end;
    else blocks.push({ header, from: index, to: end });
    index = end;
  }
  return blocks;
}

export function parseSrt(text: string): SrtDocument {
  const lines = text.replace(/^\uFEFF/, '').split(NEWLINE);
  const blocks = splitBlocks(lines);

  const sorted = blocks
    .flatMap((block) => (block.header ? [{ block, header: block.header }] : []))
    .sort((a, b) => a.header.startMs - b.header.startMs);
  const ids = new Map<Block, number>(sorted.map(({ block }, index) => [block, index + 1]));

  const cues: Cue[] = sorted.map(({ block, header }, index) => ({
    id: index + 1,
    startMs: header.startMs,
    endMs: header.endMs,
    text: lines.slice(header.textAt, block.to).join('\n'),
  }));

  const malformed: RawBlock[] = [];
  let afterCueId: number | null = null;
  for (const block of blocks) {
    if (block.header) afterCueId = ids.get(block) ?? null;
    else malformed.push({ afterCueId, text: lines.slice(block.from, block.to).join('\n') });
  }

  return { cues, malformed, eol: text.includes('\r\n') ? '\r\n' : '\n' };
}

const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

function timestamp(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(total % 1000, 3)}`;
}

export function serializeSrt(doc: SrtDocument): string {
  const ids = new Set(doc.cues.map((cue) => cue.id));
  const leading: string[] = [];
  const trailing: string[] = [];
  const after = new Map<number, string[]>();
  for (const raw of doc.malformed) {
    const block = raw.text.split(NEWLINE).join(doc.eol);
    if (raw.afterCueId === null) leading.push(block);
    else if (!ids.has(raw.afterCueId)) trailing.push(block);
    else after.set(raw.afterCueId, [...(after.get(raw.afterCueId) ?? []), block]);
  }

  const blocks = [...leading];
  doc.cues.forEach((cue, index) => {
    const lines = [String(index + 1), `${timestamp(cue.startMs)} --> ${timestamp(cue.endMs)}`];
    // Las líneas en blanco del final se confundirían con la separación entre frases.
    const body = cue.text.replace(/(?:(?:\r\n|\r|\n)[ \t]*)+$/, '');
    if (body !== '') lines.push(...body.split(NEWLINE));
    blocks.push(lines.join(doc.eol), ...(after.get(cue.id) ?? []));
  });
  blocks.push(...trailing);

  const separator = doc.eol + doc.eol;
  return blocks.length === 0 ? '' : blocks.join(separator) + separator;
}
