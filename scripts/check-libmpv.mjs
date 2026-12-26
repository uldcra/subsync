// Comprobación previa al empaquetado (`beforePack` de electron-builder).
//
// Si falta la carpeta de libmpv, electron-builder solo avisa y genera un instalador sin motor.
// Aquí se detiene, y también si la compilación incluye partes GPL (D-06).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Arch } from 'electron-builder';

// Los mismos nombres que espera electron/paths.ts.
const LIBMPV_NAMES = {
  linux: 'libmpv.so.2',
  darwin: 'libmpv.2.dylib',
  win32: 'libmpv-2.dll',
};

export default function checkLibmpv({ electronPlatformName, arch, packager }) {
  const target = `${electronPlatformName}-${Arch[arch]}`;
  const dir = join(packager.projectDir, 'vendor', 'libmpv', target);
  const fail = (reason) => {
    throw new Error(`No se puede empaquetar para ${target}: ${reason}. Ver scripts/libmpv/.`);
  };

  const name = LIBMPV_NAMES[electronPlatformName];
  if (!name) fail('sistema no previsto');
  if (!existsSync(join(dir, name))) fail(`falta vendor/libmpv/${target}/${name}`);
  if (!existsSync(join(dir, 'licenses'))) fail('faltan los textos de licencia de libmpv');

  const manifest = join(dir, 'MANIFEST.txt');
  if (!existsSync(manifest)) fail('falta MANIFEST.txt, que declara las licencias');
  const text = readFileSync(manifest, 'utf8');
  if (!/^mpv-gpl: 0\s*$/m.test(text)) fail('MANIFEST.txt no declara mpv sin GPL');
  if (!/^ffmpeg-license: LGPL /m.test(text)) fail('MANIFEST.txt no declara FFmpeg como LGPL');
}
