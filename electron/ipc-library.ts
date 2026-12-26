// Peticiones sobre lo que la app recuerda: sesión, recuperación, preferencias y vocabulario.
import { IPC } from '../shared/bridge';
import type { RestoredSession } from '../shared/subtitles';
import {
  parseId,
  parseIds,
  parseNewVocabulary,
  parsePreferences,
  parseRecovery,
  parseSession,
  parseVideoId,
} from '../shared/validate';
import type { MpvEngine } from './engine/mpv-engine';
import { failure, success, toResult } from './file-errors';
import { checkVideoFile } from './files';
import type { Handle } from './ipc';
import type { Storage } from './storage';
import type { SubtitleFiles } from './subtitle-files';
import { fingerprintFile } from './video-id';
import type { VideoTracker } from './video-tracker';
import type { Vocabulary } from './vocabulary';

export interface LibraryIpcContext {
  readonly engine: MpvEngine;
  readonly storage: Storage;
  readonly files: SubtitleFiles;
  readonly videos: VideoTracker;
  readonly vocabulary: Vocabulary;
  readonly openVideo: (path: string) => Promise<void>;
}

function required<T>(value: T | null): T {
  if (value === null) throw new Error('Petición no válida');
  return value;
}

export function registerLibraryIpc(handle: Handle, context: LibraryIpcContext): void {
  const { engine, storage, files, videos, vocabulary, openVideo } = context;

  const currentId = async () => (await videos.get())?.id ?? null;

  // Solo se guarda bajo vídeos que la app ha abierto alguna vez.
  const knownVideo = async (input: unknown) => {
    const videoId = required(parseVideoId(input));
    required(await storage.video(videoId));
    return videoId;
  };

  const loadSession = async (): Promise<RestoredSession | null> => {
    const videoId = await currentId();
    const session = videoId && (await storage.session(videoId));
    if (!session) return null;
    const restored = await Promise.all(
      session.tracks.map(({ ref, encoding }) =>
        ref.kind === 'external' ? files.read(ref.fileId, encoding ?? undefined) : null,
      ),
    );
    // Entretanto puede haberse abierto otro vídeo.
    return (await currentId()) === videoId ? { session, files: restored } : null;
  };

  const openEntry = async (id: string) => {
    const entry = await vocabulary.find(id);
    if (!entry) return failure<null>('not-found', '');

    if ((await currentId()) !== entry.videoId) {
      const video = await storage.video(entry.videoId);
      if (!video) return failure<null>('not-found', entry.videoName);
      const check = await checkVideoFile(video.path);
      if (!check.ok) {
        const { code } = check;
        const known = code === 'not-found' || code === 'no-permission' || code === 'not-a-file';
        return failure<null>(known ? code : 'failed', check.fileName);
      }
      // En esa ruta puede haber ahora otro archivo.
      const fingerprint = await toResult(video.fileName, () => fingerprintFile(check.path));
      if (!fingerprint.ok) return fingerprint;
      if (fingerprint.value !== video.fingerprint) {
        return failure<null>('not-found', video.fileName);
      }
      await openVideo(check.path);
      if ((await videos.get())?.path !== check.path) {
        return failure<null>('failed', video.fileName);
      }
    }
    engine.execute({ type: 'seek', positionMs: entry.positionMs });
    return success(null);
  };

  handle(IPC.getVideoId, currentId);
  handle(IPC.loadSession, loadSession);
  handle(IPC.saveSession, async (videoId, session) => {
    const valid = required(parseSession(session));
    await storage.setSession(await knownVideo(videoId), valid);
  });
  handle(IPC.loadRecovery, async () => {
    const videoId = await currentId();
    return videoId ? storage.recovery(videoId) : null;
  });
  handle(IPC.saveRecovery, async (videoId, data) => {
    const valid = data === null ? null : required(parseRecovery(data));
    await storage.setRecovery(await knownVideo(videoId), valid);
  });
  handle(IPC.getPreferences, () => storage.getPreferences());
  handle(IPC.setPreferences, (input) => storage.setPreferences(required(parsePreferences(input))));
  handle(IPC.listVocabulary, () => vocabulary.list());
  handle(IPC.addVocabulary, async (input) => {
    const entry = required(parseNewVocabulary(input));
    const video = await videos.get();
    if (!video?.id) throw new Error('No hay ningún vídeo identificado');
    return vocabulary.add(entry, { id: video.id, fileName: video.fileName });
  });
  handle(IPC.removeVocabulary, (ids) => vocabulary.remove(required(parseIds(ids))));
  handle(IPC.openVocabularyEntry, (id) => openEntry(required(parseId(id))));
  handle(IPC.getDataPath, () => storage.directory);
}
