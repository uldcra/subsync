// Peticiones sobre archivos de subtítulos. Las rutas salen de diálogos o de archivos arrastrados.
import { app, dialog, type BrowserWindow } from 'electron';
import { stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { serializeSrt } from '../core/srt';
import { IPC } from '../shared/bridge';
import type { FileResult, SubtitleFile } from '../shared/subtitles';
import { parseContent, parseEncoding, parseId, parseTrackId } from '../shared/validate';
import type { MpvEngine } from './engine/mpv-engine';
import { failure, FileError, toResult } from './file-errors';
import type { Handle } from './ipc';
import { extractMatroskaCues } from './matroska';
import { encodeContent, isSrtPath, MAX_SUBTITLE_BYTES, type SubtitleFiles } from './subtitle-files';
import type { VideoTracker } from './video-tracker';

export interface SubtitleIpcContext {
  readonly window: BrowserWindow;
  readonly engine: MpvEngine;
  readonly files: SubtitleFiles;
  readonly videos: VideoTracker;
}

const SRT_FILTER = { name: 'Subtítulos SRT', extensions: ['srt'] };

/** Lo que sugiere la página es solo un nombre: nunca decide la carpeta. */
function safeName(input: unknown): string {
  const name = typeof input === 'string' ? input : '';
  const clean = (name.split(/[/\\]/).pop() ?? '')
    .replace(/[\u0000-\u001f<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .slice(-120);
  const fallback = clean || 'subtitulos';
  return isSrtPath(fallback) ? fallback : `${fallback}.srt`;
}

function required<T>(value: T | null): T {
  if (value === null) throw new Error('Petición no válida');
  return value;
}

export function registerSubtitleIpc(handle: Handle, context: SubtitleIpcContext): void {
  const { window, engine, files, videos } = context;

  const choose = async (title: string, multiple: boolean, defaultPath?: string) => {
    const result = await dialog.showOpenDialog(window, {
      title,
      defaultPath,
      properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [SRT_FILTER],
    });
    return result.canceled ? [] : result.filePaths;
  };

  // El diálogo confirma lo que se elige, pero no un nombre al que luego se añade la extensión.
  const chooseDestination = async (name: string): Promise<string | null> => {
    const video = await videos.get();
    const folder = video ? dirname(video.path) : app.getPath('documents');
    const result = await dialog.showSaveDialog(window, {
      title: 'Guardar como',
      defaultPath: join(folder, name),
      filters: [SRT_FILTER],
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    });
    if (result.canceled || !result.filePath) return null;
    if (isSrtPath(result.filePath)) return result.filePath;

    const path = `${result.filePath}.srt`;
    const exists = await stat(path).then(
      () => true,
      () => false,
    );
    if (!exists) return path;
    const answer = await dialog.showMessageBox(window, {
      type: 'warning',
      message: `«${basename(path)}» ya existe. ¿Sustituirlo?`,
      buttons: ['Cancelar', 'Sustituir'],
      defaultId: 0,
      cancelId: 0,
    });
    return answer.response === 1 ? path : null;
  };

  handle(IPC.importSubtitles, async () => {
    const results: FileResult<SubtitleFile>[] = [];
    for (const path of await choose('Importar subtítulos', true)) {
      results.push(await files.importFile(path));
    }
    return results;
  });
  handle(IPC.importDropped, (path) => files.importFile(path));
  handle(IPC.rereadSubtitle, (fileId, encoding) =>
    files.read(required(parseId(fileId)), required(parseEncoding(encoding))),
  );
  handle(IPC.locateSubtitle, async (input) => {
    const fileId = required(parseId(input));
    const previous = await files.pathOf(fileId);
    if (!previous) return failure('not-found', '');
    const [path] = await choose(`Localizar ${basename(previous)}`, false, dirname(previous));
    return path ? files.relocate(fileId, path) : null;
  });
  handle(IPC.saveSubtitle, (fileId, content, encoding) =>
    files.save(
      required(parseId(fileId)),
      required(parseContent(content)),
      required(parseEncoding(encoding)),
    ),
  );
  handle(IPC.saveSubtitleAs, async (suggestedName, content, encoding) => {
    const name = safeName(suggestedName);
    const text = required(parseContent(content));
    const target = required(parseEncoding(encoding));
    // Si no se puede codificar, se dice antes de preguntar dónde guardar.
    const check = await toResult(name, async () => encodeContent(text, target));
    if (!check.ok) return check;
    const path = await chooseDestination(name);
    return path ? files.saveAs(path, text, target) : null;
  });
  handle(IPC.extractSubtitle, async (input) => {
    const trackId = required(parseTrackId(input));
    const video = await videos.get();
    if (!video) return failure('not-found', '');
    return toResult(video.fileName, async () => {
      const track = engine.getState().subtitleTracks.find((item) => item.id === trackId);
      if (track?.format !== 'text') throw new FileError('unsupported');
      const cues = await extractMatroskaCues(video.path, trackId);
      const srt = serializeSrt({ cues, malformed: [], eol: '\n' });
      if (Buffer.byteLength(srt) > MAX_SUBTITLE_BYTES) throw new FileError('too-large');
      return srt;
    });
  });
}
