// Lo único que el preload expone a la página, como `window.subsync`.
import type { PlayerCommand, PlayerState } from './player';
import type {
  FileResult,
  NewVocabularyEntry,
  Preferences,
  RecoveryData,
  RestoredSession,
  SavedFile,
  SubtitleEncoding,
  SubtitleFile,
  VideoSession,
  VocabularyEntry,
} from './subtitles';

export interface VideoStats {
  /** Fotogramas pintados desde que se cargó la página. */
  readonly presented: number;
  /** Fotogramas descartados que cuenta el motor desde que se abrió el vídeo. */
  readonly dropped: number;
  readonly backend: string;
}

export interface SubsyncBridge {
  readonly platform: 'linux' | 'darwin' | 'win32';
  openVideoDialog(): Promise<void>;
  openDroppedFile(file: File): Promise<void>;
  send(command: PlayerCommand): Promise<void>;
  dismissError(): Promise<void>;
  setVideoSize(width: number, height: number): Promise<void>;
  setFullscreen(fullscreen: boolean): Promise<void>;
  getPlayerState(): Promise<PlayerState>;
  getVideoStats(): Promise<VideoStats>;
  onPlayerState(listener: (state: PlayerState) => void): () => void;
  onFullscreen(listener: (fullscreen: boolean) => void): () => void;

  /** Diálogo para elegir uno o varios SRT. Lista vacía si se cancela. */
  importSubtitles(): Promise<FileResult<SubtitleFile>[]>;
  importDroppedSubtitle(file: File): Promise<FileResult<SubtitleFile>>;
  /** Vuelve a leer un archivo con la codificación elegida a mano. */
  rereadSubtitle(fileId: string, encoding: SubtitleEncoding): Promise<FileResult<SubtitleFile>>;
  /** Diálogo para localizar un archivo que falta. Conserva su `fileId`. `null` si se cancela. */
  locateSubtitle(fileId: string): Promise<FileResult<SubtitleFile> | null>;
  saveSubtitle(
    fileId: string,
    content: string,
    encoding: SubtitleEncoding,
  ): Promise<FileResult<SavedFile>>;
  /** `null` si se cancela. */
  saveSubtitleAs(
    suggestedName: string,
    content: string,
    encoding: SubtitleEncoding,
  ): Promise<FileResult<SavedFile> | null>;
  /** Pista de texto incluida en el vídeo abierto, convertida a SRT. */
  extractSubtitle(trackId: number): Promise<FileResult<string>>;

  /** Identificador del vídeo abierto (RF-64), o `null`. */
  getVideoId(): Promise<string | null>;
  loadSession(): Promise<RestoredSession | null>;
  /** `videoId` evita guardar en el vídeo equivocado si ha cambiado entretanto. */
  saveSession(videoId: string, session: VideoSession): Promise<void>;
  loadRecovery(): Promise<RecoveryData | null>;
  /** `null` borra lo pendiente. */
  saveRecovery(videoId: string, data: RecoveryData | null): Promise<void>;

  getPreferences(): Promise<Preferences>;
  setPreferences(preferences: Preferences): Promise<void>;

  listVocabulary(): Promise<VocabularyEntry[]>;
  /** Repetir palabra y frase en el mismo vídeo devuelve la entrada que ya había. */
  addVocabulary(entry: NewVocabularyEntry): Promise<VocabularyEntry>;
  removeVocabulary(ids: string[]): Promise<void>;
  /** Abre el vídeo de una entrada y va a su momento. */
  openVocabularyEntry(id: string): Promise<FileResult<null>>;
  /** Carpeta donde se guardan los datos, para explicarlo (RF-65). */
  getDataPath(): Promise<string>;

  /** La interfaz avisa de si hay cambios; con cambios, cerrar pregunta antes. */
  setUnsavedChanges(unsaved: boolean): Promise<void>;
  onCloseRequested(listener: () => void): () => void;
  /** Cierra de verdad, después de guardar o descartar. */
  confirmClose(): Promise<void>;
}

export const IPC = {
  openDialog: 'subsync:open-dialog',
  openDropped: 'subsync:open-dropped',
  command: 'subsync:command',
  dismissError: 'subsync:dismiss-error',
  videoSize: 'subsync:video-size',
  setFullscreen: 'subsync:set-fullscreen',
  getState: 'subsync:get-state',
  getStats: 'subsync:get-stats',
  state: 'subsync:state',
  fullscreen: 'subsync:fullscreen',
  importSubtitles: 'subsync:import-subtitles',
  importDropped: 'subsync:import-dropped',
  rereadSubtitle: 'subsync:reread-subtitle',
  locateSubtitle: 'subsync:locate-subtitle',
  saveSubtitle: 'subsync:save-subtitle',
  saveSubtitleAs: 'subsync:save-subtitle-as',
  extractSubtitle: 'subsync:extract-subtitle',
  getVideoId: 'subsync:get-video-id',
  loadSession: 'subsync:load-session',
  saveSession: 'subsync:save-session',
  loadRecovery: 'subsync:load-recovery',
  saveRecovery: 'subsync:save-recovery',
  getPreferences: 'subsync:get-preferences',
  setPreferences: 'subsync:set-preferences',
  listVocabulary: 'subsync:list-vocabulary',
  addVocabulary: 'subsync:add-vocabulary',
  removeVocabulary: 'subsync:remove-vocabulary',
  openVocabularyEntry: 'subsync:open-vocabulary-entry',
  getDataPath: 'subsync:get-data-path',
  setUnsaved: 'subsync:set-unsaved',
  closeRequested: 'subsync:close-requested',
  confirmClose: 'subsync:confirm-close',
} as const;

/** Identificador del `<canvas>` en el que el preload pinta el vídeo. */
export const VIDEO_SURFACE_ID = 'video-surface';
