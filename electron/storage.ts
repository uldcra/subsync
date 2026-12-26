// Los datos de la app (RF-65). Las rutas de los archivos solo viven aquí, nunca en la página.
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Preferences, RecoveryData, VideoSession } from '../shared/subtitles';
import { parsePreferences, parseRecovery, parseSession } from '../shared/validate';
import { JsonStore, type Parsed } from './json-store';

export const DEFAULT_PREFERENCES: Preferences = { subtitleSize: 1, characterKeys: true };

export interface FileRecord {
  readonly path: string;
  /** Huella de lo último que escribió la app, o `null` si aún no ha escrito. */
  readonly savedHash: string | null;
}

export interface VideoRecord {
  /** Última ruta conocida. */
  readonly path: string;
  readonly fileName: string;
  readonly fingerprint: string;
}

type Dictionary<T> = Readonly<Record<string, T>>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseFileRecord(input: unknown): FileRecord | null {
  if (!isObject(input) || typeof input['path'] !== 'string') return null;
  const hash = input['savedHash'];
  return { path: input['path'], savedHash: typeof hash === 'string' ? hash : null };
}

function parseVideoRecord(input: unknown): VideoRecord | null {
  if (!isObject(input)) return null;
  const { path, fileName, fingerprint } = input;
  return typeof path === 'string' && typeof fileName === 'string' && typeof fingerprint === 'string'
    ? { path, fileName, fingerprint }
    : null;
}

function dictionary<T>(path: string, parse: (input: unknown) => T | null) {
  return new JsonStore<Dictionary<T>>(
    path,
    (raw): Parsed<Dictionary<T>> => {
      if (!isObject(raw)) return null;
      const entries = Object.entries(raw);
      const valid = entries.flatMap(([key, input]) => {
        const value = parse(input);
        return value ? [[key, value] as const] : [];
      });
      return { value: Object.fromEntries(valid), intact: valid.length === entries.length };
    },
    () => ({}),
  );
}

const idOfPath = (files: Dictionary<FileRecord>, path: string): string | null =>
  Object.keys(files).find((id) => files[id]?.path === path) ?? null;

export class Storage {
  private readonly files;
  private readonly videos;
  private readonly sessions;
  private readonly preferences;
  private readonly recoveries = new Map<string, JsonStore<RecoveryData | null>>();

  constructor(readonly directory: string) {
    this.files = dictionary(join(directory, 'files.json'), parseFileRecord);
    this.videos = dictionary(join(directory, 'videos.json'), parseVideoRecord);
    this.sessions = dictionary(join(directory, 'sessions.json'), parseSession);
    this.preferences = new JsonStore<Preferences>(
      join(directory, 'preferences.json'),
      (raw) => {
        const value = parsePreferences(raw);
        return value && { value, intact: true };
      },
      () => DEFAULT_PREFERENCES,
    );
  }

  /** Identificador de una ruta: el mismo cada vez que se vuelve a elegir. */
  fileId(path: string): Promise<string> {
    return this.files.update((files) => {
      const known = idOfPath(files, path);
      if (known) return [files, known];
      const id = randomUUID();
      return [{ ...files, [id]: { path, savedHash: null } }, id];
    });
  }

  async findFileId(path: string): Promise<string | null> {
    return idOfPath(await this.files.read(), path);
  }

  async file(fileId: string): Promise<FileRecord | null> {
    return (await this.files.read())[fileId] ?? null;
  }

  setFile(fileId: string, record: FileRecord): Promise<void> {
    return this.files.update((files) => [{ ...files, [fileId]: record }, undefined]);
  }

  async video(videoId: string): Promise<VideoRecord | null> {
    return (await this.videos.read())[videoId] ?? null;
  }

  setVideo(videoId: string, record: VideoRecord): Promise<void> {
    return this.videos.update((videos) => [{ ...videos, [videoId]: record }, undefined]);
  }

  async session(videoId: string): Promise<VideoSession | null> {
    return (await this.sessions.read())[videoId] ?? null;
  }

  setSession(videoId: string, session: VideoSession): Promise<void> {
    return this.sessions.update((all) => [{ ...all, [videoId]: session }, undefined]);
  }

  recovery(videoId: string): Promise<RecoveryData | null> {
    return this.recoveryStore(videoId).read();
  }

  setRecovery(videoId: string, data: RecoveryData | null): Promise<void> {
    const store = this.recoveryStore(videoId);
    return data ? store.write(data) : store.remove();
  }

  getPreferences(): Promise<Preferences> {
    return this.preferences.read();
  }

  setPreferences(preferences: Preferences): Promise<void> {
    return this.preferences.write(preferences);
  }

  // Un archivo por vídeo: se escribe a menudo y puede ser grande.
  private recoveryStore(videoId: string): JsonStore<RecoveryData | null> {
    let store = this.recoveries.get(videoId);
    if (!store) {
      store = new JsonStore<RecoveryData | null>(
        join(this.directory, 'recovery', `${videoId}.json`),
        (raw) => {
          const value = parseRecovery(raw);
          return value && { value, intact: true };
        },
        () => null,
      );
      this.recoveries.set(videoId, store);
    }
    return store;
  }
}
