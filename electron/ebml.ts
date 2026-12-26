// Lo mínimo de EBML, el formato de Matroska: elementos con identificador, tamaño y datos.
import type { FileHandle } from 'node:fs/promises';

const CHUNK_BYTES = 64 * 1024;
const MAX_HEADER_BYTES = 12;

export interface ElementHeader {
  readonly id: number;
  /** `null` si no está declarado. */
  readonly size: number | null;
  readonly headerLength: number;
}

export interface Element {
  readonly id: number;
  readonly data: Buffer;
}

/** El archivo se acaba antes de lo que dice. */
export class TruncatedError extends Error {}

export class MalformedError extends Error {}

/** Entero de longitud variable. `keepMarker` para los identificadores. */
export function readVint(
  buffer: Buffer,
  offset: number,
  keepMarker: boolean,
): { value: number | null; length: number } {
  const first = buffer[offset];
  if (first === undefined) throw new TruncatedError();
  if (first === 0) throw new MalformedError();
  const length = Math.clz32(first) - 23;
  if (offset + length > buffer.length) throw new TruncatedError();
  const mask = 0xff >> length;
  let value = keepMarker ? first : first & mask;
  let unknown = !keepMarker && (first & mask) === mask;
  for (let index = 1; index < length; index++) {
    const byte = buffer[offset + index] ?? 0;
    value = value * 256 + byte;
    if (byte !== 0xff) unknown = false;
  }
  if (unknown) return { value: null, length };
  if (!Number.isSafeInteger(value)) throw new MalformedError();
  return { value, length };
}

export function parseHeader(buffer: Buffer, offset: number): ElementHeader {
  const id = readVint(buffer, offset, true);
  if (id.value === null || id.length > 4) throw new MalformedError();
  const size = readVint(buffer, offset + id.length, false);
  return { id: id.value, size: size.value, headerLength: id.length + size.length };
}

/** Los hijos de un elemento que ya está entero en memoria. */
export function* children(buffer: Buffer): Generator<Element> {
  let offset = 0;
  while (offset < buffer.length) {
    const { id, size, headerLength } = parseHeader(buffer, offset);
    const start = offset + headerLength;
    if (size === null || start + size > buffer.length) throw new MalformedError();
    yield { id, data: buffer.subarray(start, start + size) };
    offset = start + size;
  }
}

export function readUint(data: Buffer): number {
  if (data.length > 8) throw new MalformedError();
  let value = 0;
  for (const byte of data) value = value * 256 + byte;
  return value;
}

/** Lee por trozos, de modo que saltar un bloque ajeno no cuesta leerlo. */
export class EbmlReader {
  private chunk = Buffer.alloc(0);
  private start = 0;

  constructor(
    private readonly file: FileHandle,
    readonly fileSize: number,
  ) {}

  async bytes(position: number, length: number): Promise<Buffer> {
    if (position + length > this.fileSize) throw new TruncatedError();
    if (position < this.start || position + length > this.start + this.chunk.length) {
      const wanted = Math.min(Math.max(length, CHUNK_BYTES), this.fileSize - position);
      const buffer = Buffer.allocUnsafe(wanted);
      let filled = 0;
      while (filled < wanted) {
        const { bytesRead } = await this.file.read(
          buffer,
          filled,
          wanted - filled,
          position + filled,
        );
        if (!bytesRead) break;
        filled += bytesRead;
      }
      if (filled < length) throw new TruncatedError();
      this.chunk = buffer.subarray(0, filled);
      this.start = position;
    }
    return this.chunk.subarray(position - this.start, position - this.start + length);
  }

  async header(position: number): Promise<ElementHeader> {
    if (position >= this.fileSize) throw new TruncatedError();
    const available = Math.min(MAX_HEADER_BYTES, this.fileSize - position);
    return parseHeader(await this.bytes(position, available), 0);
  }
}
