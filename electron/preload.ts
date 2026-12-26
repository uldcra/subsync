// Puente entre el proceso principal y la página. Expone solo funciones concretas.
import { contextBridge, ipcRenderer, sharedTexture, webUtils } from 'electron';
import { IPC, VIDEO_SURFACE_ID, type SubsyncBridge, type VideoStats } from '../shared/bridge';
import type { PlayerState } from '../shared/player';

let presented = 0;

// El vídeo se pinta aquí para que el fotograma nunca cruce al código de la página.
sharedTexture.setSharedTextureReceiver(async ({ importedSharedTexture }) => {
  const frame = importedSharedTexture.getVideoFrame();
  try {
    const canvas = document.getElementById(VIDEO_SURFACE_ID);
    if (!(canvas instanceof HTMLCanvasElement)) return;
    if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
      canvas.width = frame.displayWidth;
      canvas.height = frame.displayHeight;
    }
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;
    context.drawImage(frame, 0, 0);
    presented++;
  } finally {
    frame.close();
    importedSharedTexture.release();
  }
});

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: unknown, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const bridge: SubsyncBridge = {
  platform: process.platform as SubsyncBridge['platform'],
  openVideoDialog: () => ipcRenderer.invoke(IPC.openDialog),
  openDroppedFile: async (file) => {
    // Solo un archivo real arrastrado por el usuario tiene ruta.
    const path = webUtils.getPathForFile(file);
    if (path) await ipcRenderer.invoke(IPC.openDropped, path);
  },
  send: (command) => ipcRenderer.invoke(IPC.command, command),
  dismissError: () => ipcRenderer.invoke(IPC.dismissError),
  setVideoSize: (width, height) => ipcRenderer.invoke(IPC.videoSize, width, height),
  setFullscreen: (fullscreen) => ipcRenderer.invoke(IPC.setFullscreen, fullscreen),
  getPlayerState: () => ipcRenderer.invoke(IPC.getState) as Promise<PlayerState>,
  getVideoStats: async () => {
    const stats = (await ipcRenderer.invoke(IPC.getStats)) as Omit<VideoStats, 'presented'>;
    return { ...stats, presented };
  },
  onPlayerState: (listener) => subscribe(IPC.state, listener),
  onFullscreen: (listener) => subscribe(IPC.fullscreen, listener),

  importSubtitles: () => ipcRenderer.invoke(IPC.importSubtitles),
  importDroppedSubtitle: async (file) => {
    const path = webUtils.getPathForFile(file);
    if (!path) return { ok: false, code: 'not-found', fileName: file.name };
    return ipcRenderer.invoke(IPC.importDropped, path);
  },
  rereadSubtitle: (fileId, encoding) => ipcRenderer.invoke(IPC.rereadSubtitle, fileId, encoding),
  locateSubtitle: (fileId) => ipcRenderer.invoke(IPC.locateSubtitle, fileId),
  saveSubtitle: (fileId, content, encoding) =>
    ipcRenderer.invoke(IPC.saveSubtitle, fileId, content, encoding),
  saveSubtitleAs: (suggestedName, content, encoding) =>
    ipcRenderer.invoke(IPC.saveSubtitleAs, suggestedName, content, encoding),
  extractSubtitle: (trackId) => ipcRenderer.invoke(IPC.extractSubtitle, trackId),

  getVideoId: () => ipcRenderer.invoke(IPC.getVideoId),
  loadSession: () => ipcRenderer.invoke(IPC.loadSession),
  saveSession: (videoId, session) => ipcRenderer.invoke(IPC.saveSession, videoId, session),
  loadRecovery: () => ipcRenderer.invoke(IPC.loadRecovery),
  saveRecovery: (videoId, data) => ipcRenderer.invoke(IPC.saveRecovery, videoId, data),

  getPreferences: () => ipcRenderer.invoke(IPC.getPreferences),
  setPreferences: (preferences) => ipcRenderer.invoke(IPC.setPreferences, preferences),

  listVocabulary: () => ipcRenderer.invoke(IPC.listVocabulary),
  addVocabulary: (entry) => ipcRenderer.invoke(IPC.addVocabulary, entry),
  removeVocabulary: (ids) => ipcRenderer.invoke(IPC.removeVocabulary, ids),
  openVocabularyEntry: (id) => ipcRenderer.invoke(IPC.openVocabularyEntry, id),
  getDataPath: () => ipcRenderer.invoke(IPC.getDataPath),

  setUnsavedChanges: (unsaved) => ipcRenderer.invoke(IPC.setUnsaved, unsaved),
  onCloseRequested: (listener) => subscribe(IPC.closeRequested, () => listener()),
  confirmClose: () => ipcRenderer.invoke(IPC.confirmClose),
};

contextBridge.exposeInMainWorld('subsync', bridge);
