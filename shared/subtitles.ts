// Contrato de subtítulos, sesión y vocabulario. Lo usan el proceso principal, `core/` y la interfaz.

export type SubtitleEncoding = 'utf-8' | 'utf-8-bom' | 'windows-1252';

/** Una frase. Los tiempos son milisegundos enteros. */
export interface Cue {
  /** Identidad estable: no cambia al reordenar ni al renumerar. */
  readonly id: number;
  readonly startMs: number;
  readonly endMs: number;
  /** Texto tal cual, con etiquetas como `<i>` y saltos `\n`. */
  readonly text: string;
}

/** Bloque que no se entiende. Se conserva para no perderlo al guardar. */
export interface RawBlock {
  /** Frase detrás de la que estaba, o `null` si iba al principio. */
  readonly afterCueId: number | null;
  readonly text: string;
}

export interface SrtDocument {
  readonly cues: readonly Cue[];
  readonly malformed: readonly RawBlock[];
  readonly eol: '\n' | '\r\n';
}

/** Un archivo leído. La página nunca ve la ruta: solo `fileId`. */
export interface SubtitleFile {
  readonly fileId: string;
  readonly fileName: string;
  readonly content: string;
  readonly encoding: SubtitleEncoding;
  /** No se está seguro de la codificación: conviene ofrecer elegirla. */
  readonly uncertain: boolean;
}

export type FileErrorCode =
  | 'not-found'
  | 'no-permission'
  | 'not-a-file'
  | 'too-large'
  | 'not-text'
  /** Hay caracteres que la codificación del archivo no puede representar. */
  | 'encoding'
  | 'unsupported'
  | 'failed';

export type FileResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: FileErrorCode; readonly fileName: string };

export interface SavedFile {
  readonly fileId: string;
  readonly fileName: string;
  /** Se acaba de crear la copia de seguridad del original (D-02). */
  readonly backupCreated: boolean;
}

export const TRACK_COLORS = [
  { hex: '#ffffff', name: 'Blanco' },
  { hex: '#f5d547', name: 'Amarillo' },
  { hex: '#7fdcf0', name: 'Celeste' },
  { hex: '#9be08a', name: 'Verde' },
  { hex: '#ffb38a', name: 'Naranja' },
] as const;

export type Slot = 'top' | 'bottom';

/** Referencia a una pista que sobrevive entre sesiones. */
export type TrackRef =
  | { readonly kind: 'external'; readonly fileId: string }
  | { readonly kind: 'internal'; readonly trackId: number };

export interface SessionTrack {
  readonly ref: TrackRef;
  readonly color: string;
  readonly encoding: SubtitleEncoding | null;
}

/** Lo que se recuerda de cada vídeo (RF-18). */
export interface VideoSession {
  readonly tracks: readonly SessionTrack[];
  /** Índices en `tracks`, o `null`. */
  readonly top: number | null;
  readonly bottom: number | null;
  readonly audioTrackId: number | null;
}

/** Resultado de reabrir un vídeo: la sesión y sus archivos ya leídos, en el orden de `tracks`. */
export interface RestoredSession {
  readonly session: VideoSession;
  /** `null` en las pistas internas. */
  readonly files: readonly (FileResult<SubtitleFile> | null)[];
}

/** Cambios pendientes de una pista, para recuperarlos tras un cierre inesperado (RF-53). */
export interface RecoveryTrack {
  readonly ref: TrackRef;
  readonly name: string;
  readonly document: SrtDocument;
}

export interface RecoveryData {
  readonly tracks: readonly RecoveryTrack[];
}

export interface VocabularyEntry {
  readonly id: string;
  readonly word: string;
  readonly phrase: string;
  /** Código de idioma (`en`, `es`) o `null`. */
  readonly language: string | null;
  readonly videoId: string;
  readonly videoName: string;
  readonly positionMs: number;
  /** Fecha ISO 8601. */
  readonly createdAt: string;
}

export type NewVocabularyEntry = Pick<
  VocabularyEntry,
  'word' | 'phrase' | 'language' | 'positionMs'
>;

export interface Preferences {
  /** De 0,6 a 2 (RF-17). */
  readonly subtitleSize: number;
  /** Atajos de una sola tecla de carácter: F, + y −. Se pueden desactivar (WCAG 2.1.4). */
  readonly characterKeys: boolean;
}
