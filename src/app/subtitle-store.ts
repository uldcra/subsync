import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import {
  activeCues,
  makePairing,
  movedIds,
  overlappingIds,
  partnerIds,
  scaleCues,
  setEdge,
  setText,
  shiftBoth,
  type Scope,
} from '../../core/cues';
import {
  createHistory,
  pushHistory,
  redo,
  replacePresent,
  undo,
  type History,
} from '../../core/history';
import { parseSrt, serializeSrt } from '../../core/srt';
import { describeSubtitleFile } from '../../core/track-name';
import { trackLabels } from '../../core/tracks';
import type { SubtitleTrack } from '../../shared/player';
import {
  TRACK_COLORS,
  type Cue,
  type FileErrorCode,
  type FileResult,
  type RawBlock,
  type RecoveryData,
  type SessionTrack,
  type Slot,
  type SrtDocument,
  type SubtitleEncoding,
  type SubtitleFile,
  type TrackRef,
  type VideoSession,
} from '../../shared/subtitles';
import { PlayerStore, SUBSYNC_BRIDGE } from './player-store';

type Cues = readonly Cue[];

/** Una pista tal como estaba al empezar un arrastre. */
interface GestureTrack {
  readonly key: string;
  readonly base: History<Cues>;
}

/** `idle`: interna sin leer todavía. `missing`: no se encuentra su archivo. */
export type TrackStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'image';

export interface Track {
  readonly key: string;
  readonly ref: TrackRef;
  readonly name: string;
  readonly language: string | null;
  /** Vacío en las internas. */
  readonly fileName: string;
  readonly color: string;
  readonly encoding: SubtitleEncoding;
  readonly uncertain: boolean;
  readonly status: TrackStatus;
  readonly malformed: readonly RawBlock[];
  readonly eol: SrtDocument['eol'];
  readonly history: History<Cues>;
  /** Lo que hay en el archivo: si es otro objeto, hay cambios sin guardar. */
  readonly savedCues: Cues;
  /** Inicios al cargar, para enseñar cuánto se ha movido cada frase. */
  readonly originalStarts: ReadonlyMap<number, number>;
  readonly selectedId: number | null;
}

export interface Message {
  readonly text: string;
  readonly kind: 'info' | 'error';
  readonly action?: { readonly label: string; readonly run: () => void };
}

export interface UnsavedPrompt {
  readonly names: readonly string[];
}
export type UnsavedAnswer = 'save' | 'discard' | 'cancel';

export const MIN_SIZE = 0.6;
export const MAX_SIZE = 2;
const RECOVERY_DELAY_MS = 800;
const EMPTY: Cues = [];
const list = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

const clampSize = (size: number): number =>
  Number.isFinite(size) ? Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)) * 10) / 10 : 1;

const refKey = (ref: TrackRef): string =>
  ref.kind === 'external' ? `file:${ref.fileId}` : `internal:${ref.trackId}`;

export const isDirty = (track: Track): boolean => track.history.present !== track.savedCues;

export const trackCues = (track: Track | null): Cues => track?.history.present ?? EMPTY;

const ERRORS: Record<FileErrorCode, (file: string) => string> = {
  'not-found': (file) => `No se encuentra ${file}. Comprueba que no se haya movido o borrado.`,
  'no-permission': (file) =>
    `No hay permiso para usar ${file}. Cambia sus permisos o elige otra carpeta.`,
  'not-a-file': (file) => `${file} no es un archivo.`,
  'too-large': (file) => `${file} es demasiado grande para ser un archivo de subtítulos.`,
  'not-text': (file) => `${file} no contiene texto. Elige un archivo .srt.`,
  encoding: (file) => `${file} tiene caracteres que su codificación actual no admite.`,
  unsupported: (file) => `No se pueden leer los subtítulos incluidos en ${file}.`,
  failed: (file) =>
    `No se ha podido completar la operación con ${file}. El archivo anterior sigue intacto.`,
};
const errorText = (code: FileErrorCode, fileName: string): string =>
  ERRORS[code](fileName ? `«${fileName}»` : 'el archivo');

function withDocument(track: Track, document: SrtDocument): Track {
  return {
    ...track,
    status: 'ready',
    malformed: document.malformed,
    eol: document.eol,
    history: createHistory(document.cues),
    savedCues: document.cues,
    originalStarts: new Map(document.cues.map((cue) => [cue.id, cue.startMs])),
    selectedId: document.cues[0]?.id ?? null,
  };
}

/** Pistas de subtítulos del vídeo abierto: posición, edición, guardado y recuperación. */
@Service()
export class SubtitleStore {
  private readonly bridge = inject(SUBSYNC_BRIDGE);
  private readonly player = inject(PlayerStore);

  private readonly trackList = signal<readonly Track[]>([]);
  private readonly slotKeys = signal<Record<Slot, string | null>>({ top: null, bottom: null });
  private readonly editingKey = signal<string | null>(null);
  private readonly videoId = signal<string | null>(null);

  readonly tracks = this.trackList.asReadonly();
  readonly top = computed(() => this.find(this.slotKeys().top));
  readonly bottom = computed(() => this.find(this.slotKeys().bottom));
  /** Subtítulos visibles u ocultos con el botón. */
  readonly visible = signal(true);
  readonly size = signal(1);
  readonly defaultSize = signal(1);
  /** Atajos F, + y −. Está aquí porque las preferencias se guardan juntas. */
  readonly characterKeys = signal(true);
  readonly scope = signal<Scope>('following');
  /** Mover a la vez la otra pista (RF-37). No se guarda en la sesión. */
  readonly both = signal(false);
  /** Aviso del último movimiento; vacío si no hay nada que decir. */
  readonly notice = signal('');
  readonly message = signal<Message | null>(null);
  readonly unsavedPrompt = signal<UnsavedPrompt | null>(null);
  readonly recoverable = signal<RecoveryData | null>(null);

  readonly editing = computed(
    () => this.find(this.editingKey()) ?? this.bottom() ?? this.top() ?? null,
  );
  readonly editingCues = computed(() => trackCues(this.editing()));
  readonly selectedCue = computed(() => {
    const id = this.editing()?.selectedId;
    return this.editingCues().find((cue) => cue.id === id) ?? null;
  });
  /** La otra pista visible, para emparejar frases. */
  readonly other = computed(() => {
    const key = this.editing()?.key;
    return [this.top(), this.bottom()].find((track) => track && track.key !== key) ?? null;
  });
  /** La otra pista, si se puede mover a la vez que la editada. */
  readonly pairable = computed(() => {
    const other = this.other();
    return other?.status === 'ready' && trackCues(other).length ? other : null;
  });
  /** La pista que se está moviendo junto con la editada. */
  readonly partner = computed(() => (this.both() ? this.pairable() : null));
  readonly pairing = computed(() => makePairing(trackCues(this.other())));
  readonly overlaps = computed(() => overlappingIds(this.editingCues()));
  /** Frases de cada pista que movería el alcance activo, para marcarlas antes. */
  readonly moving = computed((): ReadonlyMap<string, ReadonlySet<number>> => {
    const moving = new Map<string, ReadonlySet<number>>();
    const track = this.editing();
    const cue = this.selectedCue();
    if (!track || !cue) return moving;
    moving.set(track.key, movedIds(this.editingCues(), cue.id, this.scope()));
    const partner = this.partner();
    if (partner) {
      const ids = partnerIds(this.editingCues(), cue.id, this.scope(), trackCues(partner));
      moving.set(partner.key, ids);
    }
    return moving;
  });
  readonly dirtyTracks = computed(() => this.trackList().filter(isDirty));
  readonly canUndo = computed(() => !!this.editing()?.history.past.length);
  readonly canRedo = computed(() => !!this.editing()?.history.future.length);
  readonly summary = computed(() => {
    if (!this.player.ready()) return '';
    if (!this.visible()) return 'Subtítulos ocultos';
    const names = [this.top(), this.bottom()]
      .filter((track) => !!track && track.status !== 'missing')
      .map((track) => track!.name);
    return names.join(' y ') || 'Sin subtítulos';
  });
  readonly activeTop = computed(() => this.activeIn(this.top()));
  readonly activeBottom = computed(() => this.activeIn(this.bottom()));

  private answerPrompt: ((answer: UnsavedAnswer) => void) | null = null;
  private gesture: (GestureTrack & { readonly partner: GestureTrack | null }) | null = null;
  /** Pasos conjuntos: los `present` que nacieron a la vez, en los dos sentidos (RF-37). */
  private readonly links = new WeakMap<Cues, Cues>();
  /** Frase cuyo texto se está escribiendo: las pulsaciones seguidas son un solo paso. */
  private typing: string | null = null;
  /** Cambia con cada vídeo: descarta respuestas que llegan tarde. */
  private generation = 0;

  constructor() {
    this.player.beforeOpen = () => this.confirmPending();
    void this.bridge.getPreferences().then(
      ({ subtitleSize, characterKeys }) => {
        this.defaultSize.set(clampSize(subtitleSize));
        this.size.set(clampSize(subtitleSize));
        this.characterKeys.set(characterKeys);
      },
      (error: unknown) => console.error(error),
    );
    const stopClose = this.bridge.onCloseRequested(() => void this.close());
    inject(DestroyRef).onDestroy(stopClose);

    effect(() => {
      const load = this.player.load();
      untracked(() => this.onLoad(load.status));
    });
    // Mientras se restaura no hay `videoId`: así no se guarda una sesión a medias.
    effect(() => {
      const id = this.videoId();
      const session = this.session();
      if (id) void this.quiet(this.bridge.saveSession(id, session));
    });
    effect(() => {
      const unsaved = this.dirtyTracks().length > 0;
      void this.quiet(this.bridge.setUnsavedChanges(unsaved));
    });
    effect((onCleanup) => {
      const id = this.videoId();
      const tracks = this.dirtyTracks();
      // Lo recuperable no se pisa hasta que se decida qué hacer con ello.
      if (!id || this.recoverable()) return;
      const data: RecoveryData | null = tracks.length
        ? {
            tracks: tracks.map((track) => ({
              ref: track.ref,
              name: track.name,
              document: this.documentOf(track),
            })),
          }
        : null;
      const timer = setTimeout(
        () => void this.quiet(this.bridge.saveRecovery(id, data)),
        data ? RECOVERY_DELAY_MS : 0,
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  // ---- Pistas ----

  async importFiles(): Promise<void> {
    if (!this.player.ready()) return;
    const generation = this.generation;
    const results = await this.quiet(this.bridge.importSubtitles());
    if (results && generation === this.generation) this.addFiles(results);
  }

  async importDropped(files: readonly File[]): Promise<void> {
    if (!this.player.ready()) {
      this.showError('Abre primero un vídeo y después importa los subtítulos.');
      return;
    }
    const generation = this.generation;
    const results: FileResult<SubtitleFile>[] = [];
    for (const file of files) {
      const result = await this.quiet(this.bridge.importDroppedSubtitle(file));
      if (result) results.push(result);
    }
    if (generation === this.generation) this.addFiles(results);
  }

  async remove(key: string): Promise<void> {
    if (!(await this.confirmPending([key]))) return;
    this.trackList.update((tracks) => tracks.filter((track) => track.key !== key));
    this.slotKeys.update(({ top, bottom }) => ({
      top: top === key ? null : top,
      bottom: bottom === key ? null : bottom,
    }));
    if (this.editingKey() === key) this.editingKey.set(null);
  }

  /** Elegir una pista que ya está en la otra posición intercambia las dos. */
  assign(slot: Slot, key: string | null): void {
    const track = this.find(key);
    if (key && (!track || track.status === 'image' || track.status === 'missing')) return;
    const other: Slot = slot === 'top' ? 'bottom' : 'top';
    this.slotKeys.update((slots) => {
      const next = { ...slots, [slot]: key };
      if (key && slots[other] === key) next[other] = slots[slot];
      return next;
    });
    if (!key) return;
    this.visible.set(true);
    this.editingKey.set(key);
    void this.ensureLoaded(key);
  }

  swap(): void {
    this.slotKeys.update(({ top, bottom }) => ({ top: bottom, bottom: top }));
  }

  setColor(key: string, color: string): void {
    this.patch(key, (track) => ({ ...track, color }));
  }

  /** La pista vuelve a leerse: sus cambios se perderían, así que antes se pregunta. */
  async setEncoding(key: string, encoding: SubtitleEncoding): Promise<void> {
    const track = this.find(key);
    if (track?.ref.kind !== 'external' || !(await this.confirmPending([key]))) return;
    const result = await this.quiet(this.bridge.rereadSubtitle(track.ref.fileId, encoding));
    if (result?.ok) this.patch(key, (current) => this.fill(current, result.value));
    else if (result) this.showError(errorText(result.code, result.fileName));
  }

  async locate(key: string): Promise<void> {
    const track = this.find(key);
    if (track?.ref.kind !== 'external') return;
    const result = await this.quiet(this.bridge.locateSubtitle(track.ref.fileId));
    if (result?.ok) {
      this.patch(key, (current) => this.fill(current, result.value));
      this.message.set(null);
    } else if (result) this.showError(errorText(result.code, result.fileName));
  }

  setSize(size: number): void {
    this.size.set(clampSize(size));
  }

  saveDefaultSize(size = this.size()): void {
    this.size.set(clampSize(size));
    this.defaultSize.set(this.size());
    this.savePreferences();
  }

  setCharacterKeys(enabled: boolean): void {
    this.characterKeys.set(enabled);
    this.savePreferences();
  }

  private savePreferences(): void {
    const preferences = {
      subtitleSize: this.defaultSize(),
      characterKeys: this.characterKeys(),
    };
    void this.quiet(this.bridge.setPreferences(preferences));
  }

  // ---- Edición ----

  edit(key: string): void {
    this.typing = null;
    this.notice.set('');
    this.editingKey.set(key);
    void this.ensureLoaded(key);
  }

  /** `seek` lleva el vídeo a su inicio (RF-23). */
  select(key: string, cueId: number, seek = false): void {
    if (this.editing()?.key !== key || this.editing()?.selectedId !== cueId) this.typing = null;
    this.editingKey.set(key);
    this.patch(key, (track) => ({ ...track, selectedId: cueId }));
    this.notice.set('');
    const cue = seek && this.selectedCue();
    if (cue) void this.player.send({ type: 'seek', positionMs: cue.startMs });
  }

  setText(text: string): void {
    const track = this.editing();
    const cue = this.selectedCue();
    if (!track || !cue || cue.text === text) return;
    const cues = setText(trackCues(track), cue.id, text);
    const token = `${track.key}#${cue.id}`;
    const same = this.typing === token;
    this.patch(track.key, (current) => ({
      ...current,
      history: same ? replacePresent(current.history, cues) : pushHistory(current.history, cues),
    }));
    this.typing = token;
  }

  /** Al salir del campo de texto, lo siguiente que se escriba es otro paso. */
  endTyping(): void {
    this.typing = null;
  }

  setEdge(edge: 'start' | 'end', ms: number): void {
    const track = this.editing();
    const cue = this.selectedCue();
    if (track && cue) this.commit(track.key, setEdge(trackCues(track), cue.id, edge, ms));
  }

  shift(deltaMs: number): void {
    const track = this.editing();
    const cue = this.selectedCue();
    if (!track || !cue) return;
    const partner = this.partner();
    const result = shiftBoth(trackCues(track), trackCues(partner), cue.id, this.scope(), deltaMs);
    this.commit(track.key, result.cues, partner && { key: partner.key, cues: result.partner });
    this.warn(cue, result.clamped);
  }

  /** RF-36: pasa la pista, y la otra si se mueven las dos, a otra velocidad de vídeo. */
  convertSpeed(factor: number): void {
    const track = this.editing();
    if (track?.status !== 'ready' || !trackCues(track).length) return;
    const partner = this.partner();
    const cues = scaleCues(trackCues(track), factor);
    const paired = partner && { key: partner.key, cues: scaleCues(trackCues(partner), factor) };
    this.commit(track.key, cues, paired);
    this.warnPastEnd(partner ? [track, partner] : [track]);
  }

  /** RF-34: la frase elegida empieza en la posición actual. */
  startNow(): void {
    const cue = this.selectedCue();
    if (cue) this.shift(this.player.state().positionMs - cue.startMs);
  }

  undo(): void {
    this.travel(undo);
  }

  redo(): void {
    this.travel(redo);
  }

  // Un arrastre completo es un solo paso de deshacer (RF-41): siempre se calcula desde el principio.

  beginGesture(): void {
    const track = this.editing();
    const partner = this.partner();
    this.typing = null;
    this.gesture = track
      ? {
          key: track.key,
          base: track.history,
          partner: partner ? { key: partner.key, base: partner.history } : null,
        }
      : null;
  }

  gestureShift(deltaMs: number): void {
    const cue = this.selectedCue();
    const gesture = this.gesture;
    if (!cue || !gesture) return;
    const result = shiftBoth(
      gesture.base.present,
      gesture.partner?.base.present ?? EMPTY,
      cue.id,
      this.scope(),
      Math.round(deltaMs),
    );
    this.applyGesture(result.cues, deltaMs === 0, result.partner);
    this.warn(cue, result.clamped);
  }

  /** `deltaMs` es respecto al límite que había al empezar el gesto. */
  gestureEdge(edge: 'start' | 'end', deltaMs: number): void {
    const gesture = this.gesture;
    const cue = gesture?.base.present.find(({ id }) => id === this.selectedCue()?.id);
    if (!cue || !gesture) return;
    const from = edge === 'start' ? cue.startMs : cue.endMs;
    this.applyGesture(
      setEdge(gesture.base.present, cue.id, edge, Math.round(from + deltaMs)),
      deltaMs === 0,
    );
  }

  endGesture(): void {
    this.gesture = null;
  }

  cancelGesture(): void {
    const gesture = this.gesture;
    this.gesture = null;
    for (const saved of [gesture, gesture?.partner]) {
      if (saved) this.patch(saved.key, (track) => ({ ...track, history: saved.base }));
    }
    this.notice.set('');
  }

  // ---- Guardar ----

  /** Las internas no tienen archivo: se exportan. Devuelve si ha quedado guardada. */
  async save(key = this.editing()?.key, encoding?: SubtitleEncoding): Promise<boolean> {
    const track = this.find(key ?? null);
    if (!track || track.status !== 'ready') return false;
    if (track.ref.kind === 'internal') return this.saveAs(track.key);
    const cues = trackCues(track);
    const target = encoding ?? track.encoding;
    const result = await this.quiet(
      this.bridge.saveSubtitle(track.ref.fileId, serializeSrt(this.documentOf(track)), target),
    );
    if (!result?.ok) {
      this.saveFailed(result, () => void this.save(track.key, 'utf-8'));
      return false;
    }
    this.typing = null;
    this.patch(track.key, (current) => ({ ...current, savedCues: cues, encoding: target }));
    this.message.set({
      kind: 'info',
      text: result.value.backupCreated
        ? `«${result.value.fileName}» guardado, con copia del original.`
        : `«${result.value.fileName}» guardado.`,
    });
    return true;
  }

  async saveAs(key = this.editing()?.key, encoding?: SubtitleEncoding): Promise<boolean> {
    const track = this.find(key ?? null);
    if (!track || track.status !== 'ready') return false;
    const cues = trackCues(track);
    const internal = track.ref.kind === 'internal';
    const target = encoding ?? track.encoding;
    const video = this.player.state().fileName.replace(/\.[^.]+$/, '');
    const suggested = internal ? `${video}.${track.language ?? 'subtitulos'}.srt` : track.fileName;
    const result = await this.quiet(
      this.bridge.saveSubtitleAs(suggested, serializeSrt(this.documentOf(track)), target),
    );
    if (result === null) return false;
    if (!result?.ok) {
      this.saveFailed(result, () => void this.saveAs(track.key, 'utf-8'));
      return false;
    }
    const { fileId, fileName } = result.value;
    this.typing = null;
    const ref: TrackRef = internal ? track.ref : { kind: 'external', fileId };
    const newKey = refKey(ref);
    // Guardar sobre el archivo de otra pista de la lista deja una sola.
    if (newKey !== track.key) {
      this.trackList.update((tracks) => tracks.filter((item) => item.key !== newKey));
    }
    this.patch(track.key, (current) => ({
      ...current,
      key: newKey,
      ref,
      fileName: internal ? '' : fileName,
      encoding: target,
      savedCues: cues,
    }));
    this.slotKeys.update(({ top, bottom }) => {
      const next = {
        top: top === newKey ? null : top,
        bottom: bottom === newKey ? null : bottom,
      };
      if (top === track.key) next.top = newKey;
      if (bottom === track.key) next.bottom = newKey;
      return next;
    });
    if (this.editingKey() === track.key) this.editingKey.set(newKey);
    this.message.set({ kind: 'info', text: `Copia guardada en «${fileName}».` });
    return true;
  }

  /** Pregunta por los cambios sin guardar. `true` si se puede seguir. */
  async confirmPending(keys?: readonly string[]): Promise<boolean> {
    const pending = this.dirtyTracks().filter((track) => !keys || keys.includes(track.key));
    if (!pending.length) return true;
    // Ya hay una pregunta abierta: la nueva petición no sigue adelante.
    if (this.answerPrompt) return false;
    const answer = await new Promise<UnsavedAnswer>((resolve) => {
      this.answerPrompt = resolve;
      this.unsavedPrompt.set({ names: pending.map((track) => track.name) });
    });
    if (answer !== 'save') return answer === 'discard';
    for (const track of pending) {
      if (!(await this.save(track.key))) return false;
    }
    return true;
  }

  answerUnsaved(answer: UnsavedAnswer): void {
    const resolve = this.answerPrompt;
    this.answerPrompt = null;
    this.unsavedPrompt.set(null);
    resolve?.(answer);
  }

  // ---- Recuperación ----

  acceptRecovery(): void {
    for (const { ref, name, document } of this.recoverable()?.tracks ?? []) {
      const key = refKey(ref);
      if (!this.find(key)) this.append(this.blank(ref, name, null));
      this.patch(key, (track) => {
        const loaded = track.status === 'ready' ? track : withDocument(track, document);
        return {
          ...loaded,
          malformed: document.malformed,
          history: pushHistory(createHistory(loaded.savedCues), document.cues),
          selectedId: document.cues[0]?.id ?? null,
        };
      });
    }
    this.recoverable.set(null);
  }

  discardRecovery(): void {
    this.recoverable.set(null);
  }

  // ---- Interno ----

  private async close(): Promise<void> {
    if (!(await this.confirmPending())) return;
    const id = this.videoId();
    // Lo descartado no debe ofrecerse al volver a abrir.
    if (id && !this.recoverable()) await this.quiet(this.bridge.saveRecovery(id, null));
    await this.quiet(this.bridge.confirmClose());
  }

  private onLoad(status: 'empty' | 'loading' | 'ready'): void {
    const oldId = this.videoId();
    if (oldId && !this.recoverable()) void this.quiet(this.bridge.saveRecovery(oldId, null));
    const generation = ++this.generation;
    this.videoId.set(null);
    this.trackList.set([]);
    this.slotKeys.set({ top: null, bottom: null });
    this.editingKey.set(null);
    this.recoverable.set(null);
    this.message.set(null);
    this.notice.set('');
    this.both.set(false);
    this.gesture = null;
    this.typing = null;
    if (status === 'ready') void this.restore(generation);
  }

  private async restore(generation: number): Promise<void> {
    const id = await this.quiet(this.bridge.getVideoId());
    const restored = await this.quiet(this.bridge.loadSession());
    const recovery = await this.quiet(this.bridge.loadRecovery());
    if (generation !== this.generation) return;

    const internal = this.player.state().subtitleTracks;
    const labels = trackLabels(internal);
    const missing: string[] = [];
    // Lo importado mientras se leía la sesión se conserva.
    const early = this.trackList();
    this.trackList.set([]);
    const keys: (string | null)[] = [];

    restored?.session.tracks.forEach((saved, index) => {
      const file = restored.files[index];
      if (saved.ref.kind === 'internal') {
        const { trackId } = saved.ref;
        const at = internal.findIndex((track) => track.id === trackId);
        if (at < 0) return void keys.push(null);
        this.append({ ...this.internalTrack(internal[at], labels[at]), color: saved.color });
      } else if (file) {
        const fileName = file.ok ? file.value.fileName : file.fileName;
        const { label, language } = describeSubtitleFile(fileName);
        const blank = { ...this.blank(saved.ref, label, language), fileName, color: saved.color };
        this.append(file.ok ? this.fill(blank, file.value) : { ...blank, status: 'missing' });
        if (!file.ok) missing.push(fileName);
      }
      keys.push(refKey(saved.ref));
    });
    internal.forEach((track, index) => {
      if (!this.find(`internal:${track.id}`)) this.append(this.internalTrack(track, labels[index]));
    });
    for (const track of early) if (!this.find(track.key)) this.append(track);

    if (restored) {
      const { top, bottom, audioTrackId } = restored.session;
      const usable = (index: number | null): string | null => {
        const track = this.find(index === null ? null : (keys[index] ?? null));
        return track && track.status !== 'image' ? track.key : null;
      };
      this.slotKeys.update((slots) => ({
        top: slots.top ?? usable(top),
        bottom: slots.bottom ?? usable(bottom),
      }));
      if (audioTrackId !== null && audioTrackId !== this.player.state().audioTrackId) {
        await this.player.send({ type: 'selectAudio', trackId: audioTrackId });
      }
      for (const key of Object.values(this.slotKeys())) if (key) void this.ensureLoaded(key);
    }
    if (missing.length) {
      this.showError(
        `No se encuentra ${missing.map((name) => `«${name}»`).join(', ')}. Puedes localizarlo en «Pistas».`,
      );
    }
    if (generation !== this.generation) return;
    if (recovery?.tracks.length) this.recoverable.set(recovery);
    this.videoId.set(id ?? null);
  }

  private session(): VideoSession {
    const tracks = this.trackList();
    const { top, bottom } = this.slotKeys();
    const index = (key: string | null): number | null => {
      const at = tracks.findIndex((track) => track.key === key);
      return at < 0 ? null : at;
    };
    return {
      tracks: tracks.map(({ ref, color, encoding, status }): SessionTrack => ({
        ref,
        color,
        encoding: ref.kind === 'external' && status === 'ready' ? encoding : null,
      })),
      top: index(top),
      bottom: index(bottom),
      audioTrackId: this.audioTrackId(),
    };
  }
  // La sesión no debe recalcularse con cada aviso de posición.
  private readonly audioTrackId = computed(() => this.player.state().audioTrackId);

  private readonly positionMs = computed(() => this.player.state().positionMs);

  private activeIn(track: Track | null): Cues {
    if (!track || !this.visible()) return EMPTY;
    return activeCues(trackCues(track), this.positionMs());
  }

  private addFiles(results: readonly FileResult<SubtitleFile>[]): void {
    const errors: string[] = [];
    let damaged = 0;
    let repeated = '';
    for (const result of results) {
      if (!result.ok) {
        errors.push(errorText(result.code, result.fileName));
        continue;
      }
      const file = result.value;
      const ref: TrackRef = { kind: 'external', fileId: file.fileId };
      const key = refKey(ref);
      const existing = this.find(key);
      if (existing && existing.status !== 'missing') {
        repeated = file.fileName;
        continue;
      }
      const { label, language } = describeSubtitleFile(file.fileName);
      const track = this.fill(this.blank(ref, label, language), file);
      if (!track.savedCues.length) {
        errors.push(`«${file.fileName}» no contiene subtítulos que se puedan leer.`);
        continue;
      }
      damaged += track.malformed.length;
      if (existing) this.patch(key, () => ({ ...track, color: existing.color }));
      else this.append(track);
      const { top, bottom } = this.slotKeys();
      if (!bottom && top !== key) this.assign('bottom', key);
      else if (!top && bottom !== key) this.assign('top', key);
    }
    if (errors.length) this.showError(errors.join(' '));
    else if (damaged) {
      this.message.set({
        kind: 'info',
        text:
          damaged === 1
            ? 'Hay 1 bloque que no se entiende. No se muestra, pero se conserva al guardar.'
            : `Hay ${damaged} bloques que no se entienden. No se muestran, pero se conservan al guardar.`,
      });
    } else if (repeated) {
      this.message.set({ kind: 'info', text: `«${repeated}» ya estaba en la lista.` });
    } else this.message.set(null);
  }

  private async ensureLoaded(key: string): Promise<void> {
    const track = this.find(key);
    if (track?.ref.kind !== 'internal' || track.status !== 'idle') return;
    const generation = this.generation;
    this.patch(key, (current) => ({ ...current, status: 'loading' }));
    const result = await this.quiet(this.bridge.extractSubtitle(track.ref.trackId));
    if (generation !== this.generation) return;
    if (result?.ok) {
      const document = parseSrt(result.value);
      // Si entretanto se ha recuperado una versión con cambios, no se pisa.
      this.patch(key, (current) =>
        current.status === 'loading' ? withDocument(current, document) : current,
      );
      return;
    }
    this.patch(key, (current) => ({ ...current, status: 'idle' }));
    this.slotKeys.update(({ top, bottom }) => ({
      top: top === key ? null : top,
      bottom: bottom === key ? null : bottom,
    }));
    this.showError(errorText(result?.code ?? 'failed', result?.fileName ?? ''));
  }

  private blank(ref: TrackRef, name: string, language: string | null): Track {
    return {
      key: refKey(ref),
      ref,
      name,
      language,
      fileName: '',
      color: '',
      encoding: 'utf-8',
      uncertain: false,
      status: 'idle',
      malformed: [],
      eol: '\n',
      history: createHistory(EMPTY),
      savedCues: EMPTY,
      originalStarts: new Map(),
      selectedId: null,
    };
  }

  private internalTrack(track: SubtitleTrack, name: string): Track {
    const blank = this.blank({ kind: 'internal', trackId: track.id }, name, track.language);
    return track.format === 'image' ? { ...blank, status: 'image' } : blank;
  }

  private fill(track: Track, file: SubtitleFile): Track {
    return {
      ...withDocument(track, parseSrt(file.content)),
      fileName: file.fileName,
      encoding: file.encoding,
      uncertain: file.uncertain,
    };
  }

  /** Nombre único y, si no lo tiene ya, el primer color libre: blanco y después amarillo. */
  private append(track: Track): void {
    this.trackList.update((tracks) => {
      const names = new Set(tracks.map((item) => item.name));
      let name = track.name;
      for (let number = 2; names.has(name); number++) name = `${track.name} ${number}`;
      const used = new Set(tracks.map((item) => item.color));
      const free = TRACK_COLORS.find(({ hex }) => !used.has(hex));
      const color =
        track.color || (free?.hex ?? TRACK_COLORS[tracks.length % TRACK_COLORS.length].hex);
      return [...tracks, { ...track, name, color }];
    });
  }

  private find(key: string | null): Track | null {
    return key ? (this.trackList().find((track) => track.key === key) ?? null) : null;
  }

  private patch(key: string, change: (track: Track) => Track): void {
    this.trackList.update((tracks) =>
      tracks.map((track) => (track.key === key ? change(track) : track)),
    );
  }

  private commit(key: string, cues: Cues, partner?: { key: string; cues: Cues } | null): void {
    this.typing = null;
    this.notice.set('');
    const changed = this.push(key, cues);
    if (partner && this.push(partner.key, partner.cues) && changed) this.link(cues, partner.cues);
  }

  /** Añade un paso al historial de la pista. Devuelve si cambia algún tiempo. */
  private push(key: string, cues: Cues): boolean {
    const track = this.find(key);
    if (!track || this.sameTimes(cues, trackCues(track))) return false;
    this.patch(key, (current) => ({ ...current, history: pushHistory(current.history, cues) }));
    return true;
  }

  private link(a: Cues, b: Cues): void {
    this.links.set(a, b);
    this.links.set(b, a);
  }

  private applyGesture(cues: Cues, unchanged: boolean, partnerCues?: Cues): void {
    const gesture = this.gesture;
    if (!gesture) return;
    // Siempre desde la base: sin cambios se vuelve a ella.
    const apply = ({ key, base }: GestureTrack, next: Cues): boolean => {
      const changed = !unchanged && !this.sameTimes(next, base.present);
      const history = changed ? pushHistory(base, next) : base;
      this.patch(key, (track) => ({ ...track, history }));
      return changed;
    };
    const changed = apply(gesture, cues);
    if (gesture.partner && partnerCues && apply(gesture.partner, partnerCues) && changed) {
      this.link(cues, partnerCues);
    }
  }

  private sameTimes(a: Cues, b: Cues): boolean {
    return (
      a.length === b.length &&
      a.every(
        (cue, index) =>
          cue.id === b[index].id &&
          cue.startMs === b[index].startMs &&
          cue.endMs === b[index].endMs,
      )
    );
  }

  private warn(cue: Cue, clamped: boolean): void {
    if (clamped) {
      this.notice.set('Se ha llegado al inicio del vídeo: no se puede adelantar más.');
    } else if (
      this.scope() === 'twoPoints' &&
      !this.moving()
        .get(this.editing()?.key ?? '')
        ?.has(cue.id)
    ) {
      this.notice.set(
        'La primera frase queda fija. Elige otra más adelante para ajustar el resto.',
      );
    } else {
      this.notice.set('');
    }
  }

  /** Avisa de las frases que han quedado más allá del final del vídeo; no se borra ninguna. */
  private warnPastEnd(tracks: readonly Track[]): void {
    const { durationMs } = this.player.state();
    if (durationMs <= 0) return;
    let total = 0;
    const parts: string[] = [];
    for (const { key, name } of tracks) {
      const count = trackCues(this.find(key)).filter((cue) => cue.startMs > durationMs).length;
      if (!count) continue;
      total += count;
      parts.push(`${count} ${count === 1 ? 'frase' : 'frases'} de ${name}`);
    }
    if (!total) return;
    const verb = total === 1 ? 'empieza' : 'empiezan';
    this.notice.set(`${list.format(parts)} ${verb} después del final del vídeo.`);
  }

  private travel(step: (history: History<Cues>) => History<Cues>): void {
    const track = this.editing();
    if (!track) return;
    this.typing = null;
    this.notice.set('');
    const history = step(track.history);
    if (history === track.history) return;
    // Un paso conjunto: al deshacer manda el estado que se deja; al rehacer, el que se recupera.
    const undoing = step === undo;
    const linked = this.links.get(undoing ? track.history.present : history.present);
    this.patch(track.key, (current) => ({ ...current, history }));
    if (!linked) return;
    // Se busca por el contenido, no por la clave: «Guardar como…» la cambia.
    const other = this.trackList().find(
      (item) =>
        item.key !== track.key &&
        (undoing ? item.history.present : item.history.future[0]) === linked,
    );
    if (other) this.patch(other.key, (current) => ({ ...current, history: step(current.history) }));
  }

  private documentOf(track: Track): SrtDocument {
    return { cues: trackCues(track), malformed: track.malformed, eol: track.eol };
  }

  private saveFailed(result: FileResult<unknown> | undefined | null, asUtf8: () => void): void {
    const code = result && !result.ok ? result.code : 'failed';
    this.message.set({
      kind: 'error',
      text: errorText(code, result && !result.ok ? result.fileName : ''),
      ...(code === 'encoding' ? { action: { label: 'Guardar en UTF-8', run: asUtf8 } } : {}),
    });
  }

  private showError(text: string): void {
    this.message.set({ kind: 'error', text });
  }

  /** `undefined` si el puente falla: el fallo queda en la consola. */
  private quiet<T>(task: Promise<T>): Promise<T | undefined> {
    return task.catch((error: unknown) => {
      console.error(error);
      return undefined;
    });
  }
}
