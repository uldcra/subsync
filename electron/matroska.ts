// Saca una pista de texto de un Matroska (RF-13) sin cargar el vídeo en memoria.
import { open } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import type { Cue } from '../shared/subtitles';
import {
  children,
  EbmlReader,
  MalformedError,
  readUint,
  readVint,
  TruncatedError,
  type ElementHeader,
} from './ebml';
import { FileError } from './file-errors';
import { assText, tidyText } from './subtitle-text';

const ID = {
  ebml: 0x1a45dfa3,
  segment: 0x18538067,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackType: 0x83,
  codecId: 0x86,
  defaultDuration: 0x23e383,
  contentEncodings: 0x6d80,
  contentEncoding: 0x6240,
  encodingOrder: 0x5031,
  encodingScope: 0x5032,
  encodingType: 0x5033,
  compression: 0x5034,
  compAlgo: 0x4254,
  compSettings: 0x4255,
  cluster: 0x1f43b675,
  timestamp: 0xe7,
  simpleBlock: 0xa3,
  blockGroup: 0xa0,
  block: 0xa1,
  blockDuration: 0x9b,
} as const;

const SUBTITLE_TYPE = 0x11;
const TEXT_CODECS = new Set(['S_TEXT/UTF8', 'S_TEXT/ASCII']);
const ASS_CODECS = new Set(['S_TEXT/ASS', 'S_TEXT/SSA', 'S_ASS', 'S_SSA']);

const MAX_METADATA_BYTES = 16 * 1024 * 1024;
const MAX_BLOCK_BYTES = 4 * 1024 * 1024;
const MAX_CUES = 100_000;
// Para los bloques que no declaran duración.
const FALLBACK_DURATION_MS = 5000;

interface Encoding {
  readonly order: number;
  readonly scope: number;
  readonly type: number;
  readonly algo: number;
  readonly settings: Buffer;
}

interface Track {
  readonly number: number;
  readonly ass: boolean;
  readonly defaultDurationNs: number | null;
  /** En el orden en que hay que deshacerlas. */
  readonly encodings: readonly Encoding[];
}

/** En las unidades del archivo, hasta saber su escala. */
interface Block {
  readonly ticks: number;
  readonly durationTicks: number | null;
  readonly data: Buffer;
}

function parseEncoding(data: Buffer): Encoding {
  let order = 0;
  let scope = 1;
  let type = 0;
  let algo = 0;
  let settings: Buffer = Buffer.alloc(0);
  for (const child of children(data)) {
    if (child.id === ID.encodingOrder) order = readUint(child.data);
    else if (child.id === ID.encodingScope) scope = readUint(child.data);
    else if (child.id === ID.encodingType) type = readUint(child.data);
    else if (child.id === ID.compression) {
      for (const inner of children(child.data)) {
        if (inner.id === ID.compAlgo) algo = readUint(inner.data);
        else if (inner.id === ID.compSettings) settings = Buffer.from(inner.data);
      }
    }
  }
  return { order, scope, type, algo, settings };
}

/** La pista de subtítulos número `trackId`, contando desde 1 como mpv. */
function findTrack(tracks: Buffer, trackId: number): Track {
  let position = 0;
  for (const entry of children(tracks)) {
    if (entry.id !== ID.trackEntry) continue;
    const fields = new Map([...children(entry.data)].map((child) => [child.id, child.data]));
    const type = fields.get(ID.trackType);
    if (!type || readUint(type) !== SUBTITLE_TYPE || ++position !== trackId) continue;

    const codec = fields.get(ID.codecId)?.toString('latin1').replace(/\0+$/, '') ?? '';
    const ass = ASS_CODECS.has(codec);
    const number = fields.get(ID.trackNumber);
    if ((!ass && !TEXT_CODECS.has(codec)) || !number) throw new FileError('unsupported');

    const defaultDuration = fields.get(ID.defaultDuration);
    const encodings = fields.get(ID.contentEncodings);
    return {
      number: readUint(number),
      ass,
      defaultDurationNs: defaultDuration ? readUint(defaultDuration) : null,
      encodings: encodings
        ? [...children(encodings)]
            .filter((child) => child.id === ID.contentEncoding)
            .map((child) => parseEncoding(child.data))
            .filter((encoding) => encoding.scope & 1)
            .sort((a, b) => b.order - a.order)
        : [],
    };
  }
  throw new FileError('not-found');
}

function decodeFrame(data: Buffer, encodings: readonly Encoding[]): Buffer {
  return encodings.reduce((current, { type, algo, settings }) => {
    // Sin cifrado, y solo zlib (0) o cabecera recortada (3).
    if (type === 0 && algo === 0) {
      return inflateSync(current, { maxOutputLength: MAX_BLOCK_BYTES });
    }
    if (type === 0 && algo === 3) return Buffer.concat([settings, current]);
    throw new FileError('unsupported');
  }, data);
}

class SegmentReader {
  private scaleNs = 1_000_000;
  private track: Track | null = null;
  private clusterTicks = 0;
  private firstClusterTicks: number | null = null;
  private readonly blocks: Block[] = [];

  constructor(
    private readonly reader: EbmlReader,
    private readonly trackId: number,
  ) {}

  async read(start: number, end: number): Promise<Cue[]> {
    let position = start;
    // Las pistas pueden ir detrás de los clústeres: entonces se vuelve al primero.
    let skippedCluster: number | null = null;
    try {
      while (position < end) {
        const header = await this.reader.header(position);
        const data = position + header.headerLength;
        if (header.id === ID.segment || header.id === ID.ebml) break;
        if (header.id === ID.cluster) {
          if (this.track) {
            // Se entra en él: así no importa si declara su tamaño.
            position = data;
            continue;
          }
          skippedCluster ??= position;
        }
        if (header.size === null) throw new FileError('unsupported');
        const next = data + header.size;
        await this.element(header, data);
        if (header.id === ID.tracks && skippedCluster !== null) {
          position = skippedCluster;
          skippedCluster = null;
        } else {
          position = next;
        }
      }
    } catch (error) {
      // Un archivo a medio descargar: vale lo que haya hasta ahí.
      if (!(error instanceof TruncatedError)) throw error;
    }
    if (!this.track) throw new FileError('failed');
    return this.cues(this.track);
  }

  private async element(header: ElementHeader, data: number): Promise<void> {
    switch (header.id) {
      case ID.info:
        for (const child of children(await this.load(data, header.size, MAX_METADATA_BYTES))) {
          if (child.id === ID.timestampScale) this.scaleNs = readUint(child.data);
        }
        break;
      case ID.tracks:
        if (!this.track) {
          this.track = findTrack(
            await this.load(data, header.size, MAX_METADATA_BYTES),
            this.trackId,
          );
        }
        break;
      case ID.timestamp:
        this.clusterTicks = readUint(await this.load(data, header.size, 8));
        this.firstClusterTicks ??= this.clusterTicks;
        break;
      case ID.simpleBlock:
        if (this.track) await this.addBlock(this.track, data, header.size ?? 0, null);
        break;
      case ID.blockGroup:
        if (this.track) await this.blockGroup(this.track, data, data + (header.size ?? 0));
        break;
    }
  }

  private load(position: number, size: number | null, limit: number): Promise<Buffer> {
    if (size === null || size > limit) throw new MalformedError();
    return this.reader.bytes(position, size);
  }

  private async blockGroup(track: Track, start: number, end: number): Promise<void> {
    let block: { data: number; size: number } | null = null;
    let duration: number | null = null;
    for (let position = start; position < end;) {
      const { id, size, headerLength } = await this.reader.header(position);
      const data = position + headerLength;
      if (size === null || data + size > end) throw new MalformedError();
      if (id === ID.block) block = { data, size };
      else if (id === ID.blockDuration) duration = readUint(await this.load(data, size, 8));
      position = data + size;
    }
    if (block) await this.addBlock(track, block.data, block.size, duration);
  }

  private async addBlock(
    track: Track,
    position: number,
    size: number,
    durationTicks: number | null,
  ): Promise<void> {
    // Basta la cabecera para saber si es de nuestra pista.
    const head = await this.reader.bytes(position, Math.min(size, 11));
    const number = readVint(head, 0, false);
    if (number.value !== track.number) return;
    if (size > MAX_BLOCK_BYTES) throw new MalformedError();
    const block = await this.reader.bytes(position, size);
    const offset = number.length;
    if (block.length < offset + 3) throw new MalformedError();
    // Los subtítulos no van entrelazados en un mismo bloque.
    if ((block[offset + 2] ?? 0) & 0x06) throw new FileError('unsupported');
    if (this.blocks.length >= MAX_CUES) throw new FileError('too-large');
    this.blocks.push({
      ticks: this.clusterTicks + block.readInt16BE(offset),
      durationTicks,
      data: decodeFrame(Buffer.from(block.subarray(offset + 3)), track.encodings),
    });
  }

  private cues(track: Track): Cue[] {
    const toMs = (ticks: number) => Math.round((ticks * this.scaleNs) / 1_000_000);
    // mpv empieza a contar en el primer clúster.
    const origin = this.firstClusterTicks ?? 0;
    const ordered = [...this.blocks].sort((a, b) => a.ticks - b.ticks);
    const seen = new Set<string>();
    const cues: Cue[] = [];
    ordered.forEach((block, index) => {
      const raw = block.data.toString('utf8');
      const text = track.ass ? assText(raw) : tidyText(raw);
      if (!text) return;
      const startMs = Math.max(0, toMs(block.ticks - origin));
      let durationMs: number;
      if (block.durationTicks !== null) {
        durationMs = toMs(block.durationTicks);
      } else if (track.defaultDurationNs) {
        durationMs = Math.round(track.defaultDurationNs / 1_000_000);
      } else {
        const following = ordered[index + 1];
        const gap = following ? toMs(following.ticks - block.ticks) : FALLBACK_DURATION_MS;
        durationMs = Math.min(FALLBACK_DURATION_MS, gap);
      }
      const endMs = startMs + Math.max(1, durationMs);
      // En ASS una misma frase se repite en capas para hacer bordes y sombras.
      if (track.ass) {
        const key = `${startMs},${endMs},${text}`;
        if (seen.has(key)) return;
        seen.add(key);
      }
      cues.push({ id: cues.length + 1, startMs, endMs, text });
    });
    return cues;
  }
}

/** Las frases de la pista de subtítulos `trackId`. Lanza `FileError` si no se puede. */
export async function extractMatroskaCues(path: string, trackId: number): Promise<Cue[]> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const reader = new EbmlReader(file, size);
    let position = 0;
    try {
      const first = await reader.header(position);
      if (first.id !== ID.ebml || first.size === null) throw new FileError('unsupported');
      position = first.headerLength + first.size;
      for (;;) {
        const header = await reader.header(position);
        position += header.headerLength;
        if (header.id === ID.segment) {
          const end = header.size === null ? size : Math.min(size, position + header.size);
          return await new SegmentReader(reader, trackId).read(position, end);
        }
        if (header.size === null) throw new MalformedError();
        position += header.size;
      }
    } catch (error) {
      // Si ni la cabecera se entiende, es otro contenedor.
      if (error instanceof TruncatedError || error instanceof MalformedError) {
        throw new FileError(position ? 'failed' : 'unsupported');
      }
      throw error;
    }
  } finally {
    await file.close();
  }
}
