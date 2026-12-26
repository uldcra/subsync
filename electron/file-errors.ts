// Traduce los fallos del sistema de archivos a los códigos del contrato.
import type { FileErrorCode, FileResult } from '../shared/subtitles';

export class FileError extends Error {
  constructor(readonly code: FileErrorCode) {
    super(code);
  }
}

const errnoOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException)?.code;

export const isMissing = (error: unknown): boolean => errnoOf(error) === 'ENOENT';

function fileErrorCode(error: unknown): FileErrorCode {
  if (error instanceof FileError) return error.code;
  switch (errnoOf(error)) {
    case 'ENOENT':
    case 'ENOTDIR':
      return 'not-found';
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return 'no-permission';
    case 'EISDIR':
      return 'not-a-file';
    default:
      console.error(error);
      return 'failed';
  }
}

export const success = <T>(value: T): FileResult<T> => ({ ok: true, value });

export const failure = <T>(code: FileErrorCode, fileName: string): FileResult<T> => ({
  ok: false,
  code,
  fileName,
});

export async function toResult<T>(
  fileName: string,
  work: () => Promise<T>,
): Promise<FileResult<T>> {
  try {
    return success(await work());
  } catch (error) {
    return failure(fileErrorCode(error), fileName);
  }
}
