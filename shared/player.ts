// Contrato del reproductor. Lo usan el proceso principal y la interfaz: sin Angular ni Electron.

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type Speed = (typeof SPEEDS)[number];

export interface AudioTrack {
  readonly id: number;
  readonly language: string | null;
  readonly title: string | null;
  readonly codec: string | null;
}

export interface SubtitleTrack extends AudioTrack {
  /** Las de imagen se pueden listar, pero no editar. */
  readonly format: 'text' | 'image';
}

export type PlayerStatus = 'empty' | 'loading' | 'ready';

export type PlayerErrorCode =
  'not-found' | 'no-permission' | 'not-a-file' | 'unrecognized' | 'no-video' | 'engine';

export interface PlayerError {
  readonly code: PlayerErrorCode;
  /** Archivo que falló, sin ruta. Vacío si el fallo no es de un archivo. */
  readonly fileName: string;
}

export interface PlayerState {
  readonly status: PlayerStatus;
  readonly fileName: string;
  readonly durationMs: number;
  readonly positionMs: number;
  readonly paused: boolean;
  readonly speed: number;
  /** De 0 a 100. */
  readonly volume: number;
  readonly muted: boolean;
  readonly audioTracks: readonly AudioTrack[];
  readonly audioTrackId: number | null;
  readonly subtitleTracks: readonly SubtitleTrack[];
  readonly error: PlayerError | null;
}

export const INITIAL_PLAYER_STATE: PlayerState = {
  status: 'empty',
  fileName: '',
  durationMs: 0,
  positionMs: 0,
  paused: true,
  speed: 1,
  volume: 100,
  muted: false,
  audioTracks: [],
  audioTrackId: null,
  subtitleTracks: [],
  error: null,
};

/** Órdenes que la interfaz puede dar. El proceso principal las valida antes de ejecutarlas. */
export type PlayerCommand =
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'seek'; readonly positionMs: number }
  | { readonly type: 'seekBy'; readonly deltaMs: number }
  | { readonly type: 'setSpeed'; readonly speed: Speed }
  | { readonly type: 'setVolume'; readonly volume: number }
  | { readonly type: 'setMuted'; readonly muted: boolean }
  | { readonly type: 'selectAudio'; readonly trackId: number };

/** Lo que cualquier motor de vídeo tiene que ofrecer. */
export interface PlayerEngine {
  /** El archivo ya está comprobado. Los fallos se reflejan en `state.error`. */
  open(path: string, fileName: string): Promise<void>;
  execute(command: PlayerCommand): void;
  /** Tamaño de la superficie de vídeo en píxeles físicos. */
  resize(width: number, height: number): void;
  getState(): PlayerState;
  onState(listener: (state: PlayerState) => void): () => void;
  /** Muestra un error ajeno al motor, por ejemplo un archivo que no se puede leer. */
  reportError(error: PlayerError): void;
  clearError(): void;
  dispose(): void;
}
