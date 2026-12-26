import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkVideoFile } from '../../electron/files';

// Sin permisos POSIX (Windows) o como root no se puede provocar el fallo.
const cannotDeny = process.platform === 'win32' || process.getuid?.() === 0;

describe('comprobación del archivo elegido', () => {
  let folder = '';

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'subsync-files-'));
  });

  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it('RF-01: acepta un archivo legible, con espacios y tildes', async () => {
    const path = join(folder, 'mi vídeo.mkv');
    await writeFile(path, 'x');
    expect(await checkVideoFile(path)).toEqual({ ok: true, path, fileName: 'mi vídeo.mkv' });
  });

  it('RF-01: avisa si el archivo no existe', async () => {
    expect(await checkVideoFile(join(folder, 'no-esta.mkv'))).toEqual({
      ok: false,
      code: 'not-found',
      fileName: 'no-esta.mkv',
    });
  });

  it('RF-01: rechaza una carpeta', async () => {
    const path = join(folder, 'carpeta.mkv');
    await mkdir(path);
    expect(await checkVideoFile(path)).toEqual({
      ok: false,
      code: 'not-a-file',
      fileName: 'carpeta.mkv',
    });
  });

  it.skipIf(cannotDeny)('RF-01: avisa si no hay permiso de lectura', async () => {
    const path = join(folder, 'cerrado.mkv');
    await writeFile(path, 'x');
    await chmod(path, 0o000);
    expect(await checkVideoFile(path)).toEqual({
      ok: false,
      code: 'no-permission',
      fileName: 'cerrado.mkv',
    });
  });

  it.skipIf(cannotDeny)('RF-01: avisa si no hay permiso en la carpeta', async () => {
    const locked = join(folder, 'privada');
    await mkdir(locked);
    const path = join(locked, 'dentro.mkv');
    await writeFile(path, 'x');
    await chmod(locked, 0o000);
    try {
      expect(await checkVideoFile(path)).toMatchObject({ ok: false, code: 'no-permission' });
    } finally {
      await chmod(locked, 0o700);
    }
  });

  it.each<[string, unknown]>([
    ['una ruta relativa', 'video.mkv'],
    ['una ruta vacía', ''],
    ['un byte nulo', '/tmp/video\0.mkv'],
    ['un número', 5],
    ['nada', undefined],
    ['un objeto', { path: '/tmp/video.mkv' }],
  ])('RF-01: rechaza %s sin devolver nombre', async (_case, path) => {
    expect(await checkVideoFile(path)).toEqual({ ok: false, code: 'not-found', fileName: '' });
  });
});
