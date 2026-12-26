// Lee y guarda los SRT que el usuario ha elegido. La página los conoce solo por `fileId`.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, open, readFile, stat, unlink } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { decodeSubtitle, encodeSubtitle } from '../core/encoding';
import type { FileResult, SavedFile, SubtitleEncoding, SubtitleFile } from '../shared/subtitles';
import { resolveTarget, track, writeFileAtomic } from './atomic-write';
import { failure, FileError, isMissing, toResult } from './file-errors';
import { VIDEO_EXTENSIONS } from './files';
import type { FileRecord, Storage } from './storage';

export const MAX_SUBTITLE_BYTES = 10 * 1024 * 1024;

export const isSrtPath = (path: string): boolean => extname(path).toLowerCase() === '.srt';

const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

// Un texto no lleva nulos ni apenas caracteres de control.
function looksBinary(bytes: Uint8Array): boolean {
  let controls = 0;
  for (const byte of bytes) {
    if (byte === 0) return true;
    if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 12 && byte !== 13 && byte !== 26) {
      controls++;
    }
  }
  return controls > bytes.length / 100;
}

async function readText(path: string, forced?: SubtitleEncoding) {
  if (!isSrtPath(path)) throw new FileError('unsupported');
  const info = await stat(path);
  if (!info.isFile()) throw new FileError('not-a-file');
  if (info.size > MAX_SUBTITLE_BYTES) throw new FileError('too-large');
  const bytes = await readFile(path);
  if (bytes.length > MAX_SUBTITLE_BYTES) throw new FileError('too-large');
  if (looksBinary(bytes)) throw new FileError('not-text');
  return decodeSubtitle(bytes, forced);
}

export function encodeContent(content: string, encoding: SubtitleEncoding): Uint8Array {
  const encoded = encodeSubtitle(content, encoding);
  if (!encoded.ok) throw new FileError('encoding');
  if (encoded.bytes.length > MAX_SUBTITLE_BYTES) throw new FileError('too-large');
  return encoded.bytes;
}

// Deja sitio al sufijo sin pasar del límite de 255 bytes de un nombre.
function backupStem(name: string): string {
  let stem = name;
  while (Buffer.byteLength(stem) > 230) stem = stem.slice(0, -1);
  return stem;
}

/** Copia el original junto a él sin pisar nada. `false` si ya había una copia idéntica. */
async function backUp(target: string, original: Buffer): Promise<boolean> {
  const extension = extname(target);
  const stem = join(dirname(target), backupStem(basename(target, extension)));
  const { mode } = await stat(target);
  for (let number = 1; number <= 100; number++) {
    const candidate = `${stem}.original${number > 1 ? `-${number}` : ''}${extension}`;
    let file;
    try {
      file = await open(candidate, 'wx', mode & 0o777);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const existing = await readFile(candidate).catch(() => null);
      if (existing?.equals(original)) return false;
      continue;
    }
    try {
      await file.writeFile(original);
      await file.sync();
    } catch (error) {
      await unlink(candidate).catch(() => undefined);
      throw error;
    } finally {
      await file.close();
    }
    return true;
  }
  throw new FileError('failed');
}

export class SubtitleFiles {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly storage: Storage,
    /** Ruta del vídeo abierto, para no escribir nunca sobre él (D-07). */
    private readonly videoPath: () => Promise<string | null>,
  ) {}

  importFile(path: unknown): Promise<FileResult<SubtitleFile>> {
    if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) {
      return Promise.resolve(failure('not-found', ''));
    }
    const fileName = basename(path);
    return toResult(fileName, async () => {
      const decoded = await readText(path);
      return this.describe(await this.storage.fileId(path), fileName, decoded);
    });
  }

  async read(fileId: string, encoding?: SubtitleEncoding): Promise<FileResult<SubtitleFile>> {
    const record = await this.storage.file(fileId);
    if (!record) return failure('not-found', '');
    const fileName = basename(record.path);
    return toResult(fileName, async () =>
      this.describe(fileId, fileName, await readText(record.path, encoding)),
    );
  }

  /** La pista conserva su identificador, ahora en otra ruta. */
  async relocate(fileId: string, path: string): Promise<FileResult<SubtitleFile>> {
    if (!(await this.storage.file(fileId))) return failure('not-found', '');
    const fileName = basename(path);
    return toResult(fileName, async () => {
      const decoded = await readText(path);
      await this.storage.setFile(fileId, { path, savedHash: null });
      return this.describe(fileId, fileName, decoded);
    });
  }

  async pathOf(fileId: string): Promise<string | null> {
    return (await this.storage.file(fileId))?.path ?? null;
  }

  async save(
    fileId: string,
    content: string,
    encoding: SubtitleEncoding,
  ): Promise<FileResult<SavedFile>> {
    const record = await this.storage.file(fileId);
    if (!record) return failure('not-found', '');
    return toResult(basename(record.path), () =>
      this.serial(async () => {
        const bytes = encodeContent(content, encoding);
        // Si ha desaparecido no se recrea: puede ser un disco que ya no está.
        await stat(record.path);
        const latest = (await this.storage.file(fileId)) ?? record;
        return this.write(fileId, latest, bytes, true);
      }),
    );
  }

  /** `path` lo ha elegido el usuario en el diálogo, que ya confirma si existía. */
  saveAs(
    path: string,
    content: string,
    encoding: SubtitleEncoding,
  ): Promise<FileResult<SavedFile>> {
    return toResult(basename(path), () =>
      this.serial(async () => {
        if (!isSrtPath(path)) throw new FileError('unsupported');
        const bytes = encodeContent(content, encoding);
        const known = await this.storage.findFileId(path);
        const fileId = known ?? (await this.storage.fileId(path));
        const record = (await this.storage.file(fileId)) ?? { path, savedHash: null };
        // Un archivo que ya era una pista es un original y merece su copia; otro, no.
        return this.write(fileId, record, bytes, known !== null);
      }),
    );
  }

  private describe(
    fileId: string,
    fileName: string,
    decoded: ReturnType<typeof decodeSubtitle>,
  ): SubtitleFile {
    return {
      fileId,
      fileName,
      content: decoded.text,
      encoding: decoded.encoding,
      uncertain: decoded.uncertain,
    };
  }

  private async write(
    fileId: string,
    record: FileRecord,
    bytes: Uint8Array,
    mayBackUp: boolean,
  ): Promise<SavedFile> {
    const target = await resolveTarget(record.path);
    await this.assertNotVideo(target);

    let backupCreated = false;
    if (mayBackUp) {
      const current = await readFile(target).catch((error: unknown) => {
        if (isMissing(error)) return null;
        throw error;
      });
      // Si no se va a poder escribir, tampoco se deja una copia.
      if (current) await access(target, constants.W_OK);
      // Lo que no ha escrito la app es un original que hay que conservar (D-02).
      if (current && hashOf(current) !== record.savedHash) {
        backupCreated = await backUp(target, current);
      }
    }
    await writeFileAtomic(record.path, bytes);
    await this.storage.setFile(fileId, { path: record.path, savedHash: hashOf(bytes) });
    return { fileId, fileName: basename(record.path), backupCreated };
  }

  private async assertNotVideo(target: string): Promise<void> {
    if (VIDEO_EXTENSIONS.includes(extname(target).slice(1).toLowerCase())) {
      throw new FileError('unsupported');
    }
    const video = await this.videoPath();
    if (!video) return;
    const [a, b] = await Promise.all([target, video].map((path) => stat(path).catch(() => null)));
    if (a && b && a.dev === b.dev && a.ino === b.ino) throw new FileError('unsupported');
  }

  // Dos guardados a la vez del mismo archivo no deben entrelazarse.
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work);
    this.tail = next.catch(() => undefined);
    return track(next);
  }
}
