// Puente de mentira para las pruebas: anota las órdenes y permite simular avisos.
import type { SubsyncBridge } from '../../shared/bridge';
import { INITIAL_PLAYER_STATE, type PlayerCommand, type PlayerState } from '../../shared/player';

export const READY_STATE: PlayerState = {
  ...INITIAL_PLAYER_STATE,
  status: 'ready',
  fileName: 'el-faro.mkv',
  durationMs: 48_000,
  positionMs: 14_000,
  paused: false,
  audioTracks: [
    { id: 1, language: 'en', title: null, codec: 'aac' },
    { id: 2, language: 'es', title: null, codec: 'aac' },
  ],
  audioTrackId: 1,
};

const unavailable = () => Promise.resolve({ ok: false, code: 'failed', fileName: '' } as const);

export class FakeBridge implements SubsyncBridge {
  platform: SubsyncBridge['platform'] = 'linux';
  readonly commands: PlayerCommand[] = [];
  readonly sizes: [number, number][] = [];
  readonly fullscreenRequests: boolean[] = [];
  readonly dropped: File[] = [];
  dialogs = 0;
  dismissals = 0;
  initialState: Promise<PlayerState> = Promise.resolve(INITIAL_PLAYER_STATE);
  readonly stateListeners = new Set<(state: PlayerState) => void>();
  readonly fullscreenListeners = new Set<(fullscreen: boolean) => void>();

  emitState(changes: Partial<PlayerState>, base: PlayerState = READY_STATE): void {
    for (const listener of this.stateListeners) listener({ ...base, ...changes });
  }

  emitFullscreen(fullscreen: boolean): void {
    for (const listener of this.fullscreenListeners) listener(fullscreen);
  }

  openVideoDialog(): Promise<void> {
    this.dialogs++;
    return Promise.resolve();
  }

  openDroppedFile(file: File): Promise<void> {
    this.dropped.push(file);
    return Promise.resolve();
  }

  send(command: PlayerCommand): Promise<void> {
    this.commands.push(command);
    return Promise.resolve();
  }

  dismissError(): Promise<void> {
    this.dismissals++;
    return Promise.resolve();
  }

  setVideoSize(width: number, height: number): Promise<void> {
    this.sizes.push([width, height]);
    return Promise.resolve();
  }

  setFullscreen(fullscreen: boolean): Promise<void> {
    this.fullscreenRequests.push(fullscreen);
    return Promise.resolve();
  }

  getPlayerState(): Promise<PlayerState> {
    return this.initialState;
  }

  getVideoStats() {
    return Promise.resolve({ presented: 0, dropped: 0, backend: 'fake' });
  }

  importSubtitles: SubsyncBridge['importSubtitles'] = () => Promise.resolve([]);
  importDroppedSubtitle: SubsyncBridge['importDroppedSubtitle'] = () => unavailable();
  rereadSubtitle: SubsyncBridge['rereadSubtitle'] = () => unavailable();
  locateSubtitle: SubsyncBridge['locateSubtitle'] = () => Promise.resolve(null);
  saveSubtitle: SubsyncBridge['saveSubtitle'] = () => unavailable();
  saveSubtitleAs: SubsyncBridge['saveSubtitleAs'] = () => Promise.resolve(null);
  extractSubtitle: SubsyncBridge['extractSubtitle'] = () => unavailable();
  getVideoId: SubsyncBridge['getVideoId'] = () => Promise.resolve(null);
  loadSession: SubsyncBridge['loadSession'] = () => Promise.resolve(null);
  saveSession: SubsyncBridge['saveSession'] = () => Promise.resolve();
  loadRecovery: SubsyncBridge['loadRecovery'] = () => Promise.resolve(null);
  saveRecovery: SubsyncBridge['saveRecovery'] = () => Promise.resolve();
  getPreferences: SubsyncBridge['getPreferences'] = () =>
    Promise.resolve({ subtitleSize: 1, characterKeys: true });
  setPreferences: SubsyncBridge['setPreferences'] = () => Promise.resolve();
  listVocabulary: SubsyncBridge['listVocabulary'] = () => Promise.resolve([]);
  addVocabulary: SubsyncBridge['addVocabulary'] = () => Promise.reject(new Error('Sin vídeo'));
  removeVocabulary: SubsyncBridge['removeVocabulary'] = () => Promise.resolve();
  openVocabularyEntry: SubsyncBridge['openVocabularyEntry'] = () => unavailable();
  getDataPath: SubsyncBridge['getDataPath'] = () => Promise.resolve('/datos');
  setUnsavedChanges: SubsyncBridge['setUnsavedChanges'] = () => Promise.resolve();
  onCloseRequested: SubsyncBridge['onCloseRequested'] = () => () => undefined;
  confirmClose: SubsyncBridge['confirmClose'] = () => Promise.resolve();

  onPlayerState(listener: (state: PlayerState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onFullscreen(listener: (fullscreen: boolean) => void): () => void {
    this.fullscreenListeners.add(listener);
    return () => this.fullscreenListeners.delete(listener);
  }
}

/** jsdom no tiene `ResizeObserver`. */
export class FakeResizeObserver {
  static readonly callbacks = new Set<() => void>();

  constructor(private readonly callback: () => void) {}

  observe(): void {
    FakeResizeObserver.callbacks.add(this.callback);
  }

  unobserve(): void {
    FakeResizeObserver.callbacks.delete(this.callback);
  }

  disconnect(): void {
    FakeResizeObserver.callbacks.delete(this.callback);
  }
}
