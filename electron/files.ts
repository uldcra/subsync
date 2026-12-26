// El acceso a archivos vive aquí, y solo sobre rutas que el usuario ha elegido.
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { basename, isAbsolute } from 'node:path';
import type { PlayerErrorCode } from '../shared/player';

export const VIDEO_EXTENSIONS = [
  'mkv',
  'mp4',
  'm4v',
  'mov',
  'webm',
  'avi',
  'mpg',
  'mpeg',
  'ts',
  'm2ts',
  'wmv',
  'flv',
  'ogv',
];

export type FileCheck =
  | { readonly ok: true; readonly path: string; readonly fileName: string }
  | { readonly ok: false; readonly code: PlayerErrorCode; readonly fileName: string };

export async function checkVideoFile(path: unknown): Promise<FileCheck> {
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) {
    return { ok: false, code: 'not-found', fileName: '' };
  }
  const fileName = basename(path);
  try {
    const info = await stat(path);
    if (!info.isFile()) return { ok: false, code: 'not-a-file', fileName };
    await access(path, constants.R_OK);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return {
      ok: false,
      code: code === 'EACCES' || code === 'EPERM' ? 'no-permission' : 'not-found',
      fileName,
    };
  }
  return { ok: true, path, fileName };
}
