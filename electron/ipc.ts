// Atiende las peticiones de la página. Todo lo que llega se comprueba antes de usarlo.
import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { IPC } from '../shared/bridge';
import { parseCommand, parseSurfaceSize } from '../shared/validate';
import { guardClose } from './close-guard';
import type { MpvEngine } from './engine/mpv-engine';
import { checkVideoFile, VIDEO_EXTENSIONS } from './files';
import { registerLibraryIpc } from './ipc-library';
import { registerSubtitleIpc } from './ipc-subtitles';
import { APP_SCHEME } from './protocol';
import { Storage } from './storage';
import { SubtitleFiles } from './subtitle-files';
import { VideoTracker } from './video-tracker';
import { Vocabulary } from './vocabulary';

export type Handle = (channel: string, listener: (...args: unknown[]) => unknown) => void;

export function registerIpc(window: BrowserWindow, engine: MpvEngine, dataDirectory: string): void {
  const storage = new Storage(dataDirectory);
  const videos = new VideoTracker(engine, storage);
  const files = new SubtitleFiles(storage, async () => (await videos.get())?.path ?? null);

  const handle: Handle = (channel, listener) => {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      // Solo se atiende al documento principal de la propia app.
      if (
        event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame.url.startsWith(`${APP_SCHEME}://`)
      ) {
        throw new Error('Origen no permitido');
      }
      return listener(...args);
    });
  };

  const open = async (path: unknown) => {
    const check = await checkVideoFile(path);
    if (check.ok) await videos.open(check.path, check.fileName);
    else engine.reportError({ code: check.code, fileName: check.fileName });
  };

  handle(IPC.openDialog, async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Abrir vídeo',
      properties: ['openFile'],
      filters: [
        { name: 'Vídeo', extensions: VIDEO_EXTENSIONS },
        { name: 'Todos los archivos', extensions: ['*'] },
      ],
    });
    if (!result.canceled && result.filePaths[0]) await open(result.filePaths[0]);
  });
  handle(IPC.openDropped, open);
  handle(IPC.command, (input) => {
    const command = parseCommand(input);
    if (!command) throw new Error('Orden no válida');
    engine.execute(command);
  });
  handle(IPC.dismissError, () => engine.clearError());
  handle(IPC.videoSize, (width, height) => {
    const size = parseSurfaceSize(width, height);
    if (size) engine.resize(size.width, size.height);
  });
  handle(IPC.setFullscreen, (fullscreen) => window.setFullScreen(fullscreen === true));
  handle(IPC.getState, () => engine.getState());
  handle(IPC.getStats, () => ({
    dropped: engine.getDroppedFrames(),
    backend: engine.getBackend(),
  }));

  registerSubtitleIpc(handle, { window, engine, files, videos });
  registerLibraryIpc(handle, {
    engine,
    storage,
    files,
    videos,
    vocabulary: new Vocabulary(dataDirectory),
    openVideo: open,
  });
  guardClose(window, handle);

  engine.onState((state) => {
    if (!window.isDestroyed()) window.webContents.send(IPC.state, state);
  });
  window.on('enter-full-screen', () => window.webContents.send(IPC.fullscreen, true));
  window.on('leave-full-screen', () => window.webContents.send(IPC.fullscreen, false));
}
