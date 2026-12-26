// Dónde está cada cosa, en desarrollo y empaquetada.
import { app } from 'electron';
import { join } from 'node:path';

const LIBMPV_NAMES: Partial<Record<NodeJS.Platform, string>> = {
  linux: 'libmpv.so.2',
  darwin: 'libmpv.2.dylib',
  win32: 'libmpv-2.dll',
};

export function libmpvPath(): string {
  const name = LIBMPV_NAMES[process.platform] ?? 'libmpv';
  if (app.isPackaged) return join(process.resourcesPath, 'libmpv', name);
  // Solo en desarrollo se puede señalar otra compilación.
  return (
    process.env['SUBSYNC_LIBMPV'] ??
    join(app.getAppPath(), 'vendor', 'libmpv', `${process.platform}-${process.arch}`, name)
  );
}

export const mpvConfigPath = (): string =>
  app.isPackaged
    ? join(process.resourcesPath, 'mpv.conf')
    : join(app.getAppPath(), 'electron', 'engine', 'mpv.conf');

export const uiRoot = (): string => join(app.getAppPath(), 'dist', 'subsync', 'browser');

export const labRoot = (): string => join(app.getAppPath(), 'electron', 'lab');

export const preloadPath = (): string => join(app.getAppPath(), 'dist-electron', 'preload.js');
