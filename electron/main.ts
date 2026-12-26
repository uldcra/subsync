import { app, BrowserWindow, Menu, session, shell } from 'electron';
import Mpv from 'electron-libmpv';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { flushWrites, hasPendingWrites } from './atomic-write';
import { MpvEngine } from './engine/mpv-engine';
import { createPresenter } from './engine/present-shared-texture';
import { registerIpc } from './ipc';
import { labRoot, libmpvPath, mpvConfigPath, preloadPath, uiRoot } from './paths';
import { APP_SCHEME, registerScheme, serveApp } from './protocol';

registerScheme();

// Solo en desarrollo: otra carpeta de datos, para probar sin ensuciar los reales.
const dataOverride = process.env['SUBSYNC_DATA'];
if (!app.isPackaged && dataOverride) {
  mkdirSync(resolve(dataOverride), { recursive: true });
  app.setPath('userData', resolve(dataOverride));
}

// El banco de pruebas del motor sustituye a la interfaz para comprobarlo aislado.
const lab = !app.isPackaged && process.env['SUBSYNC_LAB'] === '1';

/** GPU que usa Chromium: el motor debe pintar en la misma para compartir texturas. */
async function activeGpu(): Promise<{ vendorId: number; deviceId: number } | undefined> {
  const info = (await app.getGPUInfo('basic')) as {
    gpuDevice?: { active: boolean; vendorId: number; deviceId: number }[];
  };
  return info.gpuDevice?.find((device) => device.active);
}

function setMenu(): void {
  // El menú por defecto trae atajos (recargar, cerrar pestaña) que no son de la app.
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
}

function hardenNavigation(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url);
      return { action: 'deny' };
    });
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
}

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 800,
    minHeight: 560,
    title: 'SubSync',
    backgroundColor: '#17191c',
    show: false,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  const expected = libmpvPath();
  const engine = new MpvEngine({
    createClient: (handlers) =>
      new Mpv({
        ...handlers,
        libmpvPath: expected,
        configPath: mpvConfigPath(),
        appName: 'SubSync',
      }),
    libmpvPath: expected,
    present: createPresenter(window),
    adapter: await activeGpu(),
  });
  const failure = engine.start(1280, 720);
  if (failure) console.error('Motor no disponible:', failure);

  // En su propia subcarpeta, separados de los archivos de Chromium.
  registerIpc(window, engine, join(app.getPath('userData'), 'datos'));
  window.on('closed', () => engine.dispose());
  window.once('ready-to-show', () => window.show());
  await window.loadURL(`${APP_SCHEME}://${lab ? 'lab' : 'subsync'}/`);
}

app
  .whenReady()
  .then(async () => {
    setMenu();
    hardenNavigation();
    serveApp({ subsync: uiRoot(), lab: labRoot() });
    await createWindow();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });

// No se sale con una escritura a medias.
app.on('will-quit', (event) => {
  if (!hasPendingWrites()) return;
  event.preventDefault();
  void flushWrites().then(() => app.quit());
});

// Un solo vídeo y una sola ventana: cerrar la ventana cierra la app.
app.on('window-all-closed', () => app.quit());
