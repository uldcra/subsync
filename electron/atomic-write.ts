// Escritura que o se completa o no cambia nada.
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, open, readlink, realpath, rename, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { isMissing } from './file-errors';

const inFlight = new Set<Promise<unknown>>();

/** Anota una escritura para no cerrar la app a medias. */
export function track<T>(work: Promise<T>): Promise<T> {
  inFlight.add(work);
  const done = () => inFlight.delete(work);
  work.then(done, done);
  return work;
}

export const hasPendingWrites = (): boolean => inFlight.size > 0;

export async function flushWrites(): Promise<void> {
  while (inFlight.size) await Promise.allSettled(inFlight);
}

/** Archivo al que apunta la ruta, siguiendo enlaces, exista o no. */
export async function resolveTarget(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  let current = path;
  for (let hops = 0; hops < 40; hops++) {
    const info = await lstat(current).catch(() => null);
    if (!info?.isSymbolicLink()) return current;
    current = resolve(dirname(current), await readlink(current));
  }
  throw Object.assign(new Error('Demasiados enlaces simbólicos'), { code: 'ELOOP' });
}

export async function writeFileAtomic(
  path: string,
  data: Uint8Array | string,
  newFileMode = 0o666,
): Promise<void> {
  const target = await resolveTarget(path);
  const previous = await stat(target).catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });
  if (previous) {
    if (!previous.isFile()) {
      throw Object.assign(new Error('No es un archivo'), { code: 'EISDIR' });
    }
    // El renombrado se saltaría la protección de un archivo de solo lectura.
    await access(target, constants.W_OK);
  }

  // En la misma carpeta, para que el renombrado sea atómico.
  const temp = join(dirname(target), `.subsync-${randomBytes(8).toString('hex')}.tmp`);
  const file = await open(temp, 'wx', previous ? previous.mode & 0o777 : newFileMode);
  try {
    try {
      await file.writeFile(data);
      if (previous) {
        await file.chown(previous.uid, previous.gid).catch(() => undefined);
        await file.chmod(previous.mode & 0o7777);
      }
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  await syncDirectory(dirname(target));
}

// Asegura el renombrado en disco. No todos los sistemas lo permiten.
async function syncDirectory(path: string): Promise<void> {
  try {
    const directory = await open(path, 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } catch {
    // El archivo ya está sustituido.
  }
}
