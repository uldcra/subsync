import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import { trackLabel } from '../../core/tracks';
import { dictionaryUrl, plainText } from '../../core/words';
import type { Cue, FileErrorCode, VocabularyEntry } from '../../shared/subtitles';
import { PlayerStore, SUBSYNC_BRIDGE } from './player-store';
import { SubtitleStore, type Track } from './subtitle-store';

/** La palabra consultada y dónde se ha pulsado. */
export interface WordCardData {
  readonly entry: VocabularyEntry;
  readonly languageName: string;
  readonly url: string;
  readonly trackKey: string;
  readonly cueId: number;
  /** Tal como se ha pulsado: `entry` puede ser una anterior, con otras mayúsculas. */
  readonly word: string;
}

function languageName(track: Track): string {
  const { language, name } = track;
  if (!language || language === 'und') return name;
  return trackLabel({ id: 0, language, title: null, codec: null }, 0);
}

const openError = (code: FileErrorCode, fileName: string): string => {
  const video = fileName ? `«${fileName}»` : 'el vídeo';
  if (code === 'not-found') {
    return `No se encuentra ${video}. Ábrelo con «Abrir vídeo»: se reconoce aunque haya cambiado de nombre o de carpeta.`;
  }
  if (code === 'no-permission') return `No hay permiso para abrir ${video}.`;
  return `No se ha podido abrir ${video}.`;
};

/** Palabras consultadas (RF-60 a RF-65). */
@Service()
export class VocabularyStore {
  private readonly bridge = inject(SUBSYNC_BRIDGE);
  private readonly player = inject(PlayerStore);
  private readonly subtitles = inject(SubtitleStore);

  private readonly list = signal<readonly VocabularyEntry[]>([]);
  private readonly openCard = signal<WordCardData | null>(null);
  private readonly currentVideo = signal<string | null>(null);
  private readonly path = signal('');

  /** Todas, las más recientes primero. */
  readonly entries = computed(() =>
    [...this.list()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  readonly card = this.openCard.asReadonly();
  readonly videoId = this.currentVideo.asReadonly();
  readonly dataPath = this.path.asReadonly();

  /** Cambian con cada consulta o vídeo: descartan respuestas que llegan tarde. */
  private request = 0;
  private generation = 0;

  constructor() {
    this.bridge.listVocabulary().then(
      (entries) => this.list.set(entries),
      (error: unknown) => this.fail('No se ha podido leer el vocabulario.', error),
    );
    this.bridge.getDataPath().then(
      (path) => this.path.set(path),
      (error: unknown) => console.error(error),
    );
    effect(() => {
      const { status } = this.player.load();
      untracked(() => void this.onLoad(status));
    });
    // Al seguir viendo por cualquier medio, la ficha sobra.
    effect(() => {
      if (!this.player.paused()) untracked(() => this.closeCard());
    });
  }

  async lookup(word: string, cue: Cue, track: Track): Promise<void> {
    void this.player.send({ type: 'pause' });
    const request = ++this.request;
    try {
      const entry = await this.bridge.addVocabulary({
        word,
        phrase: plainText(cue.text).replace(/\s+/g, ' ').trim(),
        language: track.language,
        positionMs: cue.startMs,
      });
      this.list.update((list) => [...list.filter((item) => item.id !== entry.id), entry]);
      if (request !== this.request) return;
      this.openCard.set({
        entry,
        languageName: languageName(track),
        url: dictionaryUrl(word, track.language),
        trackKey: track.key,
        cueId: cue.id,
        word,
      });
    } catch (error) {
      this.fail('No se ha podido guardar la palabra.', error);
    }
  }

  closeCard(): void {
    this.request++;
    this.openCard.set(null);
  }

  resume(): void {
    this.closeCard();
    void this.player.send({ type: 'play' });
  }

  async remove(ids: readonly string[]): Promise<void> {
    if (!ids.length) return;
    try {
      await this.bridge.removeVocabulary([...ids]);
    } catch (error) {
      this.fail('No se ha podido borrar. El vocabulario sigue como estaba.', error);
      return;
    }
    const removed = new Set(ids);
    this.list.update((list) => list.filter((entry) => !removed.has(entry.id)));
    const open = this.openCard();
    if (open && removed.has(open.entry.id)) this.closeCard();
  }

  async goTo(entry: VocabularyEntry): Promise<void> {
    if (this.player.ready() && entry.videoId === this.currentVideo()) {
      this.closeCard();
      await this.player.send({ type: 'pause' });
      await this.player.send({ type: 'seek', positionMs: entry.positionMs });
      return;
    }
    if (!(await this.subtitles.confirmPending())) return;
    try {
      const result = await this.bridge.openVocabularyEntry(entry.id);
      if (!result.ok) this.fail(openError(result.code, result.fileName || entry.videoName));
    } catch (error) {
      this.fail(openError('failed', entry.videoName), error);
    }
  }

  private async onLoad(status: 'empty' | 'loading' | 'ready'): Promise<void> {
    const generation = ++this.generation;
    this.currentVideo.set(null);
    this.closeCard();
    if (status !== 'ready') return;
    try {
      const id = await this.bridge.getVideoId();
      if (generation === this.generation) this.currentVideo.set(id);
    } catch (error) {
      console.error(error);
    }
  }

  private fail(text: string, error?: unknown): void {
    if (error !== undefined) console.error(error);
    this.subtitles.message.set({ kind: 'error', text });
  }
}
