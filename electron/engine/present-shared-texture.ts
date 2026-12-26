// Entrega cada fotograma del motor a la ventana mediante `sharedTexture`.
import { sharedTexture, type BrowserWindow } from 'electron';
import type { MpvFrame } from './mpv-client';

export function createPresenter(window: BrowserWindow) {
  let failed = false;
  const reportOnce = (reason: unknown) => {
    if (!failed) console.error('No se pudo mostrar un fotograma:', reason);
    failed = true;
  };

  return (frame: MpvFrame, release: () => void): void => {
    if (window.isDestroyed() || frame.kind !== 'sharedTexture' || !frame.handle) {
      release();
      return;
    }
    let imported;
    try {
      // Debe importarse ahora: los descriptores solo valen durante esta llamada.
      imported = sharedTexture.importSharedTexture({
        textureInfo: {
          pixelFormat: frame.pixelFormat,
          codedSize: { width: frame.width, height: frame.height },
          handle: frame.handle,
        },
        // El hueco vuelve al motor cuando nadie, ni la página, usa ya la textura.
        allReferencesReleased: release,
      });
    } catch (error) {
      reportOnce(error);
      release();
      return;
    }
    sharedTexture
      .sendSharedTexture({ frame: window.webContents.mainFrame, importedSharedTexture: imported })
      .catch(reportOnce)
      .finally(() => imported.release());
  };
}
