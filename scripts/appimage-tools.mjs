// Herramientas de AppImage sin bibliotecas GPL (T-31). Lo llama scripts/check-libmpv.mjs.
//
// electron-builder copia en `usr/lib` del AppImage todo lo que su toolset trae en `lib/<arch>`,
// y ahí van libindicator3 y libappindicator3, que son GPL 3 (D-06). Son del icono de bandeja,
// que la app no usa. No hay opción para excluirlas: se hace una copia del toolset sin ellas y
// se le indica con APPIMAGE_TOOLS_PATH, que electron-builder lee después, al crear el AppImage.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import linuxToolsets from 'app-builder-lib/out/toolsets/linux.js';

// Lista cerrada: una biblioteca nueva se detiene hasta revisar su licencia (specs/licencias.md).
const ALLOWED = /^lib(Xss|Xtst|gconf-2|notify)\.so\./;
const GPL = /^lib(app)?indicator3?\.so\./;

// La del usuario, si la hay. Se guarda antes de cambiarla.
const customTools = process.env.APPIMAGE_TOOLS_PATH;

/** Prepara la copia y deja APPIMAGE_TOOLS_PATH apuntando a ella. */
export async function useToolsWithoutGpl({ projectDir, version, arch }) {
  if (customTools === undefined) delete process.env.APPIMAGE_TOOLS_PATH;
  else process.env.APPIMAGE_TOOLS_PATH = customTools;

  // Lo descarga si no está en la caché de electron-builder y comprueba su checksum.
  const { runtimeLibraries } = await linuxToolsets.getAppImageTools(version, arch);
  const source = dirname(dirname(runtimeLibraries));
  const archName = basename(runtimeLibraries);

  const libraries = readdirSync(runtimeLibraries);
  const unknown = libraries.filter((name) => !ALLOWED.test(name) && !GPL.test(name));
  if (unknown.length) {
    throw new Error(
      `El toolset de AppImage trae bibliotecas sin revisar: ${unknown.join(', ')}. ` +
        'Ver scripts/appimage-tools.mjs y specs/licencias.md.',
    );
  }

  const target = join(projectDir, 'node_modules', '.cache', 'subsync-appimage', archName);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // Sus programas son enlaces relativos a un lanzador: hay que copiarlos tal cual.
  const copy = (from, to) => cpSync(from, to, { recursive: true, verbatimSymlinks: true });
  for (const name of readdirSync(source)) {
    if (name !== 'lib') copy(join(source, name), join(target, name));
  }
  const targetLibraries = join(target, 'lib', archName);
  mkdirSync(targetLibraries, { recursive: true });
  for (const name of libraries.filter((name) => ALLOWED.test(name))) {
    copy(join(runtimeLibraries, name), join(targetLibraries, name));
  }

  process.env.APPIMAGE_TOOLS_PATH = target;
}
