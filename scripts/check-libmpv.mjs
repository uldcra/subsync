// Comprobación previa al empaquetado (`beforePack` de electron-builder).
//
// Si falta la carpeta de libmpv, electron-builder solo avisa y genera un instalador sin motor.
// Aquí se detiene, y también si la compilación incluye partes GPL (D-06).
// Lo mismo con los textos de licencia de `extraResources`: si falta uno, solo avisa.
// En Linux, además, quita del AppImage las bibliotecas GPL (appimage-tools.mjs).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Arch } from 'electron-builder';
import { useToolsWithoutGpl } from './appimage-tools.mjs';

// Los mismos nombres que espera electron/paths.ts.
const LIBMPV_NAMES = {
  linux: 'libmpv.so.2',
  darwin: 'libmpv.2.dylib',
  win32: 'libmpv-2.dll',
};

// Los orígenes de licencias de electron-builder.yml. De las carpetas se nombra cada archivo.
const LICENSE_TEXTS = [
  'dist/subsync/3rdpartylicenses.txt',
  'node_modules/@fontsource/ibm-plex-sans/LICENSE',
  'node_modules/@fontsource/ibm-plex-mono/LICENSE',
  'node_modules/node-addon-api/LICENSE.md',
  'licenses/comun/avisos-libmpv.txt',
];

const LINUX_LICENSE_TEXTS = [
  'avisos-cabeceras.txt',
  'hwdata.txt',
  // Bibliotecas que el AppImage lleva en usr/lib, y las licencias que citan sus avisos.
  'appimage/libgconf-2-4.txt',
  'appimage/libnotify4.txt',
  'appimage/libxss1.txt',
  'appimage/libxtst6.txt',
  'appimage/LGPL-2.txt',
  'appimage/LGPL-2.1.txt',
  // Código enlazado dentro del arranque del AppImage.
  'appimage-runtime/type2-runtime-LICENSE.txt',
  'appimage-runtime/libfuse-LICENSE.txt',
  'appimage-runtime/libfuse-LGPL2.txt',
  'appimage-runtime/squashfuse-LICENSE.txt',
  'appimage-runtime/musl-COPYRIGHT.txt',
  'appimage-runtime/zstd-1.5.6-LICENSE.txt',
  'appimage-runtime/zlib-LICENSE.txt',
  'appimage-runtime/mimalloc-LICENSE.txt',
].map((file) => `licenses/linux/${file}`);

export default async function checkLibmpv({ electronPlatformName, arch, packager }) {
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
  // Estos filtros usan archivos GPL aunque FFmpeg se declare LGPL (scripts/libmpv/check-ffmpeg-gpl.sh).
  if (!/^ffmpeg-configure: .*--disable-filter='?codecview,perlin/m.test(text)) {
    fail('FFmpeg incluye los filtros codecview y perlin, que son GPL');
  }

  const licenses = [
    ...LICENSE_TEXTS,
    ...(electronPlatformName === 'linux' ? LINUX_LICENSE_TEXTS : []),
  ];
  const missing = licenses.filter((file) => !existsSync(join(packager.projectDir, file)));
  if (missing.length) {
    throw new Error(
      `No se puede empaquetar para ${target}: faltan textos de licencia: ${missing.join(', ')}. ` +
        'El de dist/ lo genera `npm run build`. Ver specs/licencias.md.',
    );
  }

  if (electronPlatformName === 'linux') {
    const { projectDir, config } = packager;
    await useToolsWithoutGpl({ projectDir, version: config.toolsets?.appimage, arch });
  }
}
