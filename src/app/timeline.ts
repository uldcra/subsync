import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Scope } from '../../core/cues';
import { formatClock, formatTimecode } from '../../core/time';
import { plainText } from '../../core/words';
import type { Cue } from '../../shared/subtitles';
import { PlayerStore } from './player-store';
import { SpeedDialog } from './speed-dialog';
import { SubtitleStore, trackCues, type Track } from './subtitle-store';

interface Block {
  readonly id: number;
  readonly left: number;
  readonly width: number;
  readonly text: string;
  readonly label: string;
  readonly selected: boolean;
  readonly moving: boolean;
  readonly tab: boolean;
}

interface Lane {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly editing: boolean;
  readonly blocks: readonly Block[];
}

interface Drag {
  readonly pointerId: number;
  readonly key: string;
  readonly id: number;
  readonly kind: 'move' | 'start' | 'end';
  readonly startX: number;
  readonly startScroll: number;
  readonly moving: ReadonlyMap<string, ReadonlySet<number>>;
  moved: boolean;
}

const DEFAULT_WINDOW_MS = 50_000;
const MIN_WINDOW_MS = 5_000;
const ZOOM_FACTOR = 1.5;
const EDGE_PX = 8;
const DRAG_THRESHOLD_PX = 3;
/** Tras desplazar a mano, cuánto se espera antes de volver a seguir al cabezal. */
const MANUAL_PAUSE_MS = 2500;
const MIN_TICK_PX = 70;
const TICK_STEPS_S = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];

/** `joint` es la ayuda cuando también se mueve la otra pista (RF-37). */
const SCOPES: readonly { id: Scope; label: string; help: string; joint: string }[] = [
  {
    id: 'one',
    label: 'Solo esta',
    help: 'Solo se mueve la frase elegida. Si adelanta a otra, la lista se reordena.',
    joint: 'Se mueven la frase elegida y su pareja en la otra pista, si la tiene.',
  },
  {
    id: 'following',
    label: 'Esta y las siguientes',
    help: 'Se mueven la frase elegida y todas las que van detrás. La otra pista no cambia.',
    joint: 'Se mueven la frase elegida y todas las que van detrás, en las dos pistas.',
  },
  {
    id: 'all',
    label: 'Toda la pista',
    help: 'Se desplaza la pista entera. La otra pista no cambia.',
    joint: 'Se desplazan enteras las dos pistas.',
  },
  {
    id: 'twoPoints',
    label: 'Dos puntos',
    help: 'La primera frase queda fija y el resto se estira o encoge. Útil si el desfase va creciendo.',
    joint:
      'La primera frase de la pista elegida queda fija y el resto de las dos se estira o encoge.',
  },
];

const NUDGES = [
  { ms: -1000, label: '−1 s', title: 'Adelantar 1 s' },
  { ms: -100, label: '−0,1 s', title: 'Adelantar 0,1 s' },
  { ms: 100, label: '+0,1 s', title: 'Retrasar 0,1 s' },
  { ms: 1000, label: '+1 s', title: 'Retrasar 1 s' },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Línea de tiempo y herramientas de desfase (RF-30 a RF-44). */
@Component({
  selector: 'app-timeline',
  imports: [SpeedDialog],
  templateUrl: './timeline.html',
  styleUrl: './timeline.scss',
})
export class Timeline {
  protected readonly subtitles = inject(SubtitleStore);
  private readonly player = inject(PlayerStore);
  private readonly injector = inject(Injector);

  protected readonly scopes = computed(() => {
    const joint = !!this.subtitles.partner();
    return SCOPES.map((scope) => ({ ...scope, help: joint ? scope.joint : scope.help }));
  });
  protected readonly nudges = NUDGES;
  protected readonly help = computed(
    () =>
      this.subtitles.notice() ||
      this.scopes().find(({ id }) => id === this.subtitles.scope())?.help ||
      '',
  );
  protected readonly speedOpen = signal(false);
  protected readonly canConvert = computed(() => {
    const track = this.subtitles.editing();
    return track?.status === 'ready' && trackCues(track).length > 0;
  });

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  private readonly viewport = signal(0);
  private readonly scrollLeft = signal(0);
  private readonly windowMs = signal(DEFAULT_WINDOW_MS);
  private readonly positionMs = computed(() => this.player.state().positionMs);
  private readonly durationMs = computed(() => this.player.state().durationMs);

  private readonly laneTracks = computed(() => {
    const tracks = [this.subtitles.top(), this.subtitles.bottom(), this.subtitles.editing()];
    return tracks.filter(
      (track, index): track is Track =>
        !!track && tracks.findIndex((other) => other?.key === track.key) === index,
    );
  });
  /** El vídeo, o la última frase si acaba más tarde. */
  private readonly totalMs = computed(() => {
    let total = this.durationMs();
    for (const track of this.laneTracks()) {
      for (const cue of trackCues(track)) total = Math.max(total, cue.endMs);
    }
    return total;
  });
  private readonly maxWindowMs = computed(() => Math.max(this.totalMs(), MIN_WINDOW_MS));
  private readonly shownMs = computed(() =>
    clamp(this.windowMs(), MIN_WINDOW_MS, this.maxWindowMs()),
  );
  private readonly pxPerMs = computed(() => this.viewport() / this.shownMs());
  protected readonly width = computed(() =>
    Math.max(this.viewport(), this.totalMs() * this.pxPerMs()),
  );
  protected readonly headX = computed(() => this.positionMs() * this.pxPerMs());
  protected readonly canZoomIn = computed(() => this.shownMs() > MIN_WINDOW_MS);
  protected readonly canZoomOut = computed(() => this.shownMs() < this.maxWindowMs());

  // El intervalo pintado cambia a saltos de media pantalla, no con cada píxel.
  private readonly page = computed(() =>
    Math.floor(this.scrollLeft() / Math.max(1, this.viewport() / 2)),
  );
  private readonly range = computed(() => {
    const half = Math.max(1, this.viewport() / 2);
    const px = this.pxPerMs();
    const from = (this.page() - 1) * half;
    return px
      ? { from: from / px, to: (from + 3 * half + this.viewport()) / px }
      : { from: 0, to: 0 };
  });

  protected readonly ticks = computed(() => {
    const px = this.pxPerMs();
    if (!px) return [];
    const step =
      (TICK_STEPS_S.find((seconds) => seconds * 1000 * px >= MIN_TICK_PX) ?? 3600) * 1000;
    const { from, to } = this.range();
    const ticks: { ms: number; left: number; label: string }[] = [];
    const end = Math.min(to, this.totalMs());
    for (let ms = Math.max(0, Math.floor(from / step) * step); ms <= end; ms += step) {
      ticks.push({ ms, left: ms * px, label: formatClock(ms, this.totalMs()) });
    }
    return ticks;
  });

  private readonly selection = computed(() => {
    const track = this.subtitles.editing();
    return track?.selectedId == null ? '' : `${track.key}#${track.selectedId}`;
  });
  /** Bloque con el foco del teclado. Al cambiar la selección manda la selección. */
  private readonly focused = linkedSignal<string, { key: string; id: number } | null>({
    source: this.selection,
    computation: () => null,
  });
  /** Durante el arrastre se marca lo que se movía al empezar. */
  private readonly frozenMoving = signal<ReadonlyMap<string, ReadonlySet<number>> | null>(null);

  protected readonly lanes = computed((): readonly Lane[] => {
    const px = this.pxPerMs();
    const { from, to } = this.range();
    const editing = this.subtitles.editing();
    const moving = this.frozenMoving() ?? this.subtitles.moving();
    const focused = this.focused();
    // Principio de la zona en pantalla, también a saltos.
    const viewStart = px ? from + this.viewport() / 2 / px : 0;

    return this.laneTracks().map((track) => {
      const mine = track.key === editing?.key;
      const cues = trackCues(track);
      const selectedId = mine ? track.selectedId : null;
      const wanted = focused?.key === track.key ? focused.id : selectedId;
      const tabCue =
        cues.find((cue) => cue.id === wanted) ??
        cues.find((cue) => cue.endMs > viewStart) ??
        cues.at(-1);
      // La elegida y la del tabulador se pintan siempre: no pueden perder el foco.
      const painted = cues.filter(
        (cue) =>
          (cue.startMs < to && cue.endMs > from) || cue.id === selectedId || cue.id === tabCue?.id,
      );
      return {
        key: track.key,
        name: track.name,
        color: track.color,
        editing: mine,
        blocks: painted.map((cue): Block => {
          const text = plainText(cue.text).replace(/\s+/g, ' ');
          return {
            id: cue.id,
            left: cue.startMs * px,
            width: Math.max(3, (cue.endMs - cue.startMs) * px),
            text,
            label: `${text}, de ${formatTimecode(cue.startMs)} a ${formatTimecode(cue.endMs)}`,
            selected: cue.id === selectedId,
            moving: !!moving.get(track.key)?.has(cue.id),
            tab: cue.id === tabCue?.id,
          };
        }),
      };
    });
  });

  private drag: Drag | null = null;
  private manualAt = -Infinity;
  private programmaticLeft = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.scroller().nativeElement;
      const observer = new ResizeObserver(() => this.resize(element.clientWidth));
      observer.observe(element);
      this.viewport.set(element.clientWidth);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => this.finishDrag(true));

    // Una selección hecha fuera se trae a la vista.
    const measured = computed(() => this.viewport() > 0);
    afterRenderEffect(() => {
      this.selection();
      if (measured()) untracked(() => this.revealSelection());
    });
    afterRenderEffect(() => {
      this.positionMs();
      if (measured()) untracked(() => this.followHead());
    });
  }

  // ---- Herramientas ----

  protected setScope(scope: Scope): void {
    this.subtitles.scope.set(scope);
    this.subtitles.notice.set('');
  }

  protected toggleBoth(): void {
    this.subtitles.both.update((both) => !both);
    this.subtitles.notice.set('');
  }

  protected zoomIn(): void {
    this.zoom(1 / ZOOM_FACTOR);
  }

  protected zoomOut(): void {
    this.zoom(ZOOM_FACTOR);
  }

  protected onWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (this.drag) return;
    const left = this.scroller().nativeElement.getBoundingClientRect().left;
    this.zoom(Math.exp(clamp(event.deltaY, -200, 200) * 0.002), event.clientX - left);
  }

  protected onScroll(): void {
    const left = this.scroller().nativeElement.scrollLeft;
    if (Math.abs(left - this.programmaticLeft) > 1) this.manualAt = performance.now();
    this.programmaticLeft = left;
    this.scrollLeft.set(left);
  }

  // ---- Puntero ----

  protected onBlockPointerDown(event: PointerEvent, key: string, id: number): void {
    if (event.button !== 0 || !event.isPrimary || this.drag) return;
    event.stopPropagation();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const zone = Math.min(EDGE_PX, box.width / 3);
    const x = event.clientX - box.left;
    this.subtitles.select(key, id);
    this.focused.set({ key, id });
    this.drag = {
      pointerId: event.pointerId,
      key,
      id,
      kind: x < zone ? 'start' : x > box.width - zone ? 'end' : 'move',
      startX: event.clientX,
      startScroll: this.scroller().nativeElement.scrollLeft,
      moving: this.subtitles.moving(),
      moved: false,
    };
    // La captura va al contenedor: el bloque puede cambiar de sitio mientras se arrastra.
    this.content().nativeElement.setPointerCapture(event.pointerId);
    document.addEventListener('keydown', this.onDragKey, true);
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    const px = this.pxPerMs();
    if (!drag || event.pointerId !== drag.pointerId || !px) return;
    const dx =
      event.clientX - drag.startX + this.scroller().nativeElement.scrollLeft - drag.startScroll;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      this.frozenMoving.set(
        drag.kind === 'move' ? drag.moving : new Map([[drag.key, new Set([drag.id])]]),
      );
      this.subtitles.beginGesture();
    }
    const delta = Math.round(dx / px);
    if (drag.kind === 'move') this.subtitles.gestureShift(delta);
    else this.subtitles.gestureEdge(drag.kind, delta);
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.finishDrag(false);
    // Un clic sin arrastre lleva además el vídeo al inicio de la frase.
    if (!drag.moved) this.subtitles.select(drag.key, drag.id, true);
  }

  protected onPointerLost(event: PointerEvent): void {
    if (this.drag?.pointerId === event.pointerId) this.finishDrag(true);
  }

  protected onBackgroundPointerDown(event: PointerEvent): void {
    const px = this.pxPerMs();
    if (event.button !== 0 || this.drag || !px || !this.player.ready()) return;
    event.preventDefault();
    const left = this.content().nativeElement.getBoundingClientRect().left;
    const positionMs = Math.round(clamp((event.clientX - left) / px, 0, this.durationMs()));
    void this.player.send({ type: 'seek', positionMs });
  }

  // ---- Teclado ----

  protected onBlockClick(event: MouseEvent, key: string, id: number): void {
    // Con el ratón ya se ha atendido al soltar; `detail` es 0 con Intro o Espacio.
    if (event.detail === 0) this.subtitles.select(key, id, true);
  }

  protected onBlockKeydown(event: KeyboardEvent, key: string, id: number): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const keys = this.laneTracks().map((track) => track.key);
    const lane = keys.indexOf(key);
    const cues = trackCues(this.laneTracks()[lane] ?? null);
    const index = cues.findIndex((cue) => cue.id === id);
    let targetKey = key;
    let target: Cue | undefined;
    switch (event.key) {
      case 'ArrowLeft':
        target = cues[index - 1];
        break;
      case 'ArrowRight':
        target = cues[index + 1];
        break;
      case 'Home':
        target = cues[0];
        break;
      case 'End':
        target = cues.at(-1);
        break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const other = this.laneTracks()[lane + (event.key === 'ArrowUp' ? -1 : 1)];
        const from = cues[index];
        if (other && from) {
          targetKey = other.key;
          target = this.nearest(trackCues(other), from.startMs);
        }
        break;
      }
      default:
        return;
    }
    // Que las flechas no muevan además el vídeo.
    event.preventDefault();
    event.stopPropagation();
    if (!target) return;
    this.focused.set({ key: targetKey, id: target.id });
    this.subtitles.select(targetKey, target.id);
    this.focusBlock(targetKey, target.id);
  }

  protected onBlockFocus(key: string, id: number): void {
    this.focused.set({ key, id });
  }

  // ---- Interno ----

  /** Mientras se arrastra, las teclas no hacen otra cosa; Escape deshace el arrastre. */
  private readonly onDragKey = (event: KeyboardEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') this.finishDrag(true);
  };

  private finishDrag(cancel: boolean): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.frozenMoving.set(null);
    document.removeEventListener('keydown', this.onDragKey, true);
    if (!drag.moved) return;
    if (cancel) this.subtitles.cancelGesture();
    else this.subtitles.endGesture();
  }

  private nearest(cues: readonly Cue[], ms: number): Cue | undefined {
    let best: Cue | undefined;
    for (const cue of cues) {
      if (!best || Math.abs(cue.startMs - ms) < Math.abs(best.startMs - ms)) best = cue;
    }
    return best;
  }

  /** Enfoca ya si el bloque está pintado, para que la siguiente tecla parta de él. */
  private focusBlock(key: string, id: number): void {
    const focus = (): boolean => {
      const lane = this.laneTracks().findIndex((track) => track.key === key);
      const block = this.content().nativeElement.querySelector<HTMLElement>(
        `[data-lane="${lane}"] [data-id="${id}"]`,
      );
      block?.focus({ preventScroll: true });
      return !!block;
    };
    this.reveal(key, id);
    if (!focus()) afterNextRender(focus, { injector: this.injector });
  }

  /** `anchorX` es el punto de la vista que no debe moverse. */
  private zoom(factor: number, anchorX?: number): void {
    const element = this.scroller().nativeElement;
    const px = this.pxPerMs();
    if (!px) return;
    const head = this.headX() - element.scrollLeft;
    const anchor = anchorX ?? (head >= 0 && head <= this.viewport() ? head : this.viewport() / 2);
    const time = (element.scrollLeft + anchor) / px;
    this.windowMs.set(clamp(this.shownMs() * factor, MIN_WINDOW_MS, this.maxWindowMs()));
    this.scrollTo(time * this.pxPerMs() - anchor);
    this.manualAt = performance.now();
  }

  /** El ancho cambia la escala: se mantiene a la vista el mismo intervalo. */
  private resize(width: number): void {
    const px = this.pxPerMs();
    if (!width || width === this.viewport()) return;
    const time = px ? this.scroller().nativeElement.scrollLeft / px : 0;
    this.viewport.set(width);
    if (px) this.scrollTo(time * this.pxPerMs());
  }

  private scrollTo(left: number): void {
    const element = this.scroller().nativeElement;
    // El ancho se aplica ya para que el navegador admita el nuevo desplazamiento.
    this.content().nativeElement.style.width = `${this.width()}px`;
    element.scrollLeft = left;
    this.programmaticLeft = element.scrollLeft;
    this.scrollLeft.set(element.scrollLeft);
  }

  private followHead(): void {
    if (this.drag || performance.now() - this.manualAt < MANUAL_PAUSE_MS) return;
    const element = this.scroller().nativeElement;
    const x = this.headX();
    const view = element.clientWidth;
    if (x < element.scrollLeft || x > element.scrollLeft + view * 0.9) {
      this.scrollTo(x - view * 0.1);
    }
  }

  private revealSelection(): void {
    const track = this.subtitles.editing();
    if (track?.selectedId != null && !this.drag) this.reveal(track.key, track.selectedId);
  }

  private reveal(key: string, id: number): void {
    const cue = trackCues(this.laneTracks().find((track) => track.key === key) ?? null).find(
      (item) => item.id === id,
    );
    if (!cue) return;
    const element = this.scroller().nativeElement;
    const px = this.pxPerMs();
    const left = cue.startMs * px;
    const right = cue.endMs * px;
    const view = element.clientWidth;
    if (right > element.scrollLeft && left < element.scrollLeft + view) return;
    this.scrollTo(left - view * 0.3);
    this.manualAt = performance.now();
  }
}
