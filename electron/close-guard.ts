// Con cambios sin guardar, cerrar pregunta antes (RF-52), salvo que la página no responda.
import type { BrowserWindow } from 'electron';
import { IPC } from '../shared/bridge';
import type { Handle } from './ipc';

const ANSWER_TIMEOUT_MS = 3000;

export function guardClose(window: BrowserWindow, handle: Handle): void {
  let unsaved = false;
  let confirmed = false;
  let hung = false;
  const contents = window.webContents;

  handle(IPC.setUnsaved, (value) => {
    unsaved = value === true;
  });
  handle(IPC.confirmClose, () => {
    confirmed = true;
    window.close();
  });

  window.on('unresponsive', () => (hung = true));
  window.on('responsive', () => (hung = false));
  // Una página nueva o caída no tiene nada que guardar: queda la recuperación (RF-53).
  contents.on('did-finish-load', () => (unsaved = false));
  contents.on('render-process-gone', () => (unsaved = false));

  window.on('close', (event) => {
    if (!unsaved || confirmed || hung || contents.isCrashed()) return;
    event.preventDefault();
    contents.send(IPC.closeRequested);
    // Si la página está colgada no podrá preguntar: se cierra igualmente.
    const timer = setTimeout(() => {
      if (!window.isDestroyed()) window.destroy();
    }, ANSWER_TIMEOUT_MS);
    const answered = () => clearTimeout(timer);
    contents.executeJavaScript('0').then(answered, answered);
  });
}
