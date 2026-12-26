// Validación de lo que llega de la página. Nada de lo que venga se da por bueno.
import { SPEEDS, type PlayerCommand, type Speed } from './player';
import type {
  Cue,
  NewVocabularyEntry,
  Preferences,
  RawBlock,
  RecoveryData,
  RecoveryTrack,
  SessionTrack,
  SubtitleEncoding,
  TrackRef,
  VideoSession,
  VocabularyEntry,
} from './subtitles';

const MAX_SURFACE = 8192;
const MAX_CONTENT = 10 * 1024 * 1024;
const MAX_TRACKS = 100;
const MAX_CUES = 100_000;
const MAX_IDS = 100_000;
const MAX_WORD = 200;
const MAX_PHRASE = 5000;
const MAX_NAME = 500;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Devuelve una copia limpia de la orden, o `null` si no es válida. */
export function parseCommand(input: unknown): PlayerCommand | null {
  if (!isRecord(input)) return null;
  switch (input['type']) {
    case 'play':
      return { type: 'play' };
    case 'pause':
      return { type: 'pause' };
    case 'seek':
      return isFiniteNumber(input['positionMs'])
        ? { type: 'seek', positionMs: Math.max(0, Math.round(input['positionMs'])) }
        : null;
    case 'seekBy':
      return isFiniteNumber(input['deltaMs'])
        ? { type: 'seekBy', deltaMs: Math.round(input['deltaMs']) }
        : null;
    case 'setSpeed':
      return SPEEDS.includes(input['speed'] as Speed)
        ? { type: 'setSpeed', speed: input['speed'] as Speed }
        : null;
    case 'setVolume':
      return isFiniteNumber(input['volume'])
        ? { type: 'setVolume', volume: Math.min(100, Math.max(0, Math.round(input['volume']))) }
        : null;
    case 'setMuted':
      return typeof input['muted'] === 'boolean'
        ? { type: 'setMuted', muted: input['muted'] }
        : null;
    case 'selectAudio':
      return Number.isInteger(input['trackId']) && (input['trackId'] as number) > 0
        ? { type: 'selectAudio', trackId: input['trackId'] as number }
        : null;
    default:
      return null;
  }
}

export function parseSurfaceSize(
  width: unknown,
  height: unknown,
): { width: number; height: number } | null {
  if (!isFiniteNumber(width) || !isFiniteNumber(height) || width < 1 || height < 1) return null;
  const clamp = (value: number) => Math.min(MAX_SURFACE, Math.max(16, Math.round(value)));
  return { width: clamp(width), height: clamp(height) };
}

const isString = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;

const isTime = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const isPositiveInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;

/** Todos los elementos válidos, o `null`. */
function parseList<T>(input: unknown, max: number, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(input) || input.length > max) return null;
  const items: T[] = [];
  for (const item of input) {
    const parsed = parse(item);
    if (parsed === null) return null;
    items.push(parsed);
  }
  return items;
}

/** Identificadores que genera la app: de archivo y de entrada de vocabulario. */
export const parseId = (input: unknown): string | null =>
  typeof input === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input)
    ? input
    : null;

export const parseIds = (input: unknown): string[] | null => parseList(input, MAX_IDS, parseId);

export const parseVideoId = (input: unknown): string | null =>
  typeof input === 'string' && /^[0-9a-f]{64}$/.test(input) ? input : null;

export const parseEncoding = (input: unknown): SubtitleEncoding | null =>
  input === 'utf-8' || input === 'utf-8-bom' || input === 'windows-1252' ? input : null;

export const parseContent = (input: unknown): string | null =>
  isString(input, MAX_CONTENT) ? input : null;

export const parseTrackId = (input: unknown): number | null =>
  isPositiveInteger(input) ? input : null;

function parseTrackRef(input: unknown): TrackRef | null {
  if (!isRecord(input)) return null;
  if (input['kind'] === 'internal') {
    const trackId = parseTrackId(input['trackId']);
    return trackId === null ? null : { kind: 'internal', trackId };
  }
  const fileId = input['kind'] === 'external' ? parseId(input['fileId']) : null;
  return fileId === null ? null : { kind: 'external', fileId };
}

function parseSessionTrack(input: unknown): SessionTrack | null {
  if (!isRecord(input)) return null;
  const ref = parseTrackRef(input['ref']);
  const color = input['color'];
  const encoding = input['encoding'] === null ? null : parseEncoding(input['encoding']);
  if (!ref || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  if (encoding === null && input['encoding'] !== null) return null;
  return { ref, color, encoding };
}

export function parseSession(input: unknown): VideoSession | null {
  if (!isRecord(input)) return null;
  const tracks = parseList(input['tracks'], MAX_TRACKS, parseSessionTrack);
  if (!tracks) return null;
  const isSlot = (value: unknown): value is number | null =>
    value === null || (isTime(value) && value < tracks.length);
  const { top, bottom, audioTrackId } = input;
  if (!isSlot(top) || !isSlot(bottom)) return null;
  if (audioTrackId !== null && !isPositiveInteger(audioTrackId)) return null;
  return { tracks, top, bottom, audioTrackId };
}

function parseCue(input: unknown): Cue | null {
  if (!isRecord(input)) return null;
  const { id, startMs, endMs, text } = input;
  return isTime(id) && isTime(startMs) && isTime(endMs) && isString(text, MAX_CONTENT)
    ? { id, startMs, endMs, text }
    : null;
}

function parseRawBlock(input: unknown): RawBlock | null {
  if (!isRecord(input)) return null;
  const { afterCueId, text } = input;
  return (afterCueId === null || isTime(afterCueId)) && isString(text, MAX_CONTENT)
    ? { afterCueId, text }
    : null;
}

function parseRecoveryTrack(input: unknown): RecoveryTrack | null {
  if (!isRecord(input)) return null;
  const ref = parseTrackRef(input['ref']);
  const name = input['name'];
  const document = input['document'];
  if (!ref || !isString(name, MAX_NAME) || !isRecord(document)) return null;
  const cues = parseList(document['cues'], MAX_CUES, parseCue);
  const malformed = parseList(document['malformed'], MAX_CUES, parseRawBlock);
  const eol = document['eol'];
  if (!cues || !malformed || (eol !== '\n' && eol !== '\r\n')) return null;
  return { ref, name, document: { cues, malformed, eol } };
}

export function parseRecovery(input: unknown): RecoveryData | null {
  if (!isRecord(input)) return null;
  const tracks = parseList(input['tracks'], MAX_TRACKS, parseRecoveryTrack);
  return tracks && { tracks };
}

/** De 0,6 a 2 (RF-17). */
export function parsePreferences(input: unknown): Preferences | null {
  if (!isRecord(input)) return null;
  const size = input['subtitleSize'];
  if (!isFiniteNumber(size) || size < 0.6 || size > 2) return null;
  // Las preferencias guardadas antes de existir `characterKeys` siguen valiendo.
  return { subtitleSize: size, characterKeys: input['characterKeys'] !== false };
}

export function parseNewVocabulary(input: unknown): NewVocabularyEntry | null {
  if (!isRecord(input)) return null;
  const { word, phrase, language, positionMs } = input;
  if (!isString(word, MAX_WORD) || !word.trim() || !isString(phrase, MAX_PHRASE)) return null;
  if (language !== null && !(isString(language, 35) && /^[a-z]{2,3}(-\w+)*$/i.test(language))) {
    return null;
  }
  if (!isFiniteNumber(positionMs) || positionMs < 0) return null;
  return { word, phrase, language, positionMs: Math.round(positionMs) };
}

export function parseVocabularyEntry(input: unknown): VocabularyEntry | null {
  const entry = parseNewVocabulary(input);
  if (!entry || !isRecord(input)) return null;
  const id = parseId(input['id']);
  const videoId = parseVideoId(input['videoId']);
  const { videoName, createdAt } = input;
  return id && videoId && isString(videoName, MAX_NAME) && isString(createdAt, 40)
    ? { ...entry, id, videoId, videoName, createdAt }
    : null;
}
