import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { makePairing } from '../../core/cues';
import { formatClock, formatSeconds, formatTimecode } from '../../core/time';
import { plainText } from '../../core/words';
import type { Cue } from '../../shared/subtitles';
import { langTag } from './lang-tag';
import { PlayerStore } from './player-store';
import { isDirty, SubtitleStore, trackCues } from './subtitle-store';

interface CueRow {
  readonly uid: string;
  readonly id: number;
  readonly number: number;
  readonly start: string;
  readonly text: string;
  readonly other: string;
  readonly tag: string;
  readonly overlaps: boolean;
}

const EDGE_STEP_MS = 100;
const TIMECODE = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?:[,.](\d{1,3}))?$/;

/** `mm:ss,mmm` o `h:mm:ss,mmm`. `null` si no se entiende. */
function parseTimecode(text: string): number | null {
  const match = TIMECODE.exec(text.trim());
  if (!match) return null;
  const [, hours, minutes, seconds, fraction = ''] = match;
  if (Number(seconds) > 59 || (hours !== undefined && Number(minutes) > 59)) return null;
  const total = (Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds);
  return total * 1000 + Number(fraction.padEnd(3, '0'));
}

/** Para buscar sin distinguir mayúsculas ni tildes; la ñ se conserva. */
const fold = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/(?!(?<=n)\u0303)\p{M}/gu, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ');

function movedTag(startMs: number, originalMs: number | undefined): string {
  const delta = originalMs === undefined ? 0 : startMs - originalMs;
  if (Math.round(Math.abs(delta) / 100) === 0) return '';
  return `${delta > 0 ? '+' : '−'}${formatSeconds(Math.abs(delta))} s`;
}

const sameRow = (a: CueRow, b: CueRow): boolean =>
  a.number === b.number &&
  a.start === b.start &&
  a.text === b.text &&
  a.other === b.other &&
  a.tag === b.tag &&
  a.overlaps === b.overlaps;

/** Una fila cerrada. Solo se repinta si cambia lo suyo. */
@Component({
  selector: 'app-cue-row',
  template: `
    <button
      type="button"
      class="row"
      [tabindex]="tabbable() ? 0 : -1"
      [attr.aria-current]="selected() ? 'true' : null"
      (click)="picked.emit()"
    >
      <span class="number">{{ row().number }}</span>
      <span class="start">{{ row().start }}</span>
      <span class="texts">
        <span class="text" [attr.lang]="language()">{{ row().text }}</span>
        @if (row().other) {
          <span class="other">{{ row().other }}</span>
        }
      </span>
      @if (row().overlaps) {
        <span class="tag overlap">Se solapa</span>
      } @else if (row().tag) {
        <span class="tag"><span class="sr-only">Movida </span>{{ row().tag }}</span>
      }
    </button>
  `,
  styles: `
    :host {
      display: block;
    }

    .row {
      display: grid;
      grid-template-columns: 4ch minmax(46px, auto) minmax(0, 1fr) auto;
      gap: 8px;
      align-items: start;
      width: 100%;
      min-height: 44px;
      padding: 7px 8px;
      border: 0;
      border-radius: var(--radius);
      background: transparent;
      text-align: left;
      cursor: pointer;

      // Por dentro: la fila recorta lo que sobresale.
      &:focus-visible {
        outline-offset: -2px;
      }
    }

    .number {
      color: #a9b0ba;
    }

    .start {
      font: 13px/20px var(--mono);
    }

    .texts > span {
      display: block;
      overflow-wrap: anywhere;
    }

    .text {
      white-space: pre-line;
    }

    .other {
      color: #a9b0ba;
      font-size: 13px;
    }

    .tag {
      color: var(--focus);
      font-size: 12px;
      line-height: 20px;
      white-space: nowrap;
    }

    .overlap {
      color: var(--error);
    }
  `,
})
export class CueRowView {
  readonly row = input.required<CueRow>();
  readonly language = input.required<string | null>();
  readonly selected = input.required<boolean>();
  readonly tabbable = input.required<boolean>();
  readonly picked = output<void>();
}

/** «Empieza» o «Termina»: pasos de 0,1 s y edición a mano. */
@Component({
  selector: 'app-time-field',
  template: `
    <span class="label" aria-hidden="true">{{ label() }}</span>
    <div class="box">
      <button
        type="button"
        class="btn btn-icon"
        [attr.aria-label]="'Adelantar solo el ' + edgeName() + ' 0,1 s'"
        (click)="stepped.emit(-step)"
      >
        −
      </button>
      <input
        #field
        type="text"
        spellcheck="false"
        autocomplete="off"
        [attr.aria-label]="label() + ', en minutos:segundos,milésimas'"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="error() ? errorId() : null"
        [value]="text()"
        (change)="commit(field)"
        (keydown.escape)="revert(field, $event)"
      />
      <button
        type="button"
        class="btn btn-icon"
        [attr.aria-label]="'Retrasar solo el ' + edgeName() + ' 0,1 s'"
        (click)="stepped.emit(step)"
      >
        +
      </button>
    </div>
    @if (error()) {
      <p role="alert" [id]="errorId()">{{ error() }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .label {
      color: var(--text-dim);
      font-size: 13px;
    }

    .box {
      display: flex;
      align-items: center;
      border-radius: var(--radius);
      background: var(--bg);
    }

    .btn-icon {
      font-size: 20px;
    }

    input {
      flex: 1;
      width: 100%;
      min-width: 0;
      height: 44px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: var(--radius);
      background: transparent;
      font: 13px var(--mono);
      text-align: center;

      &:hover {
        border-color: var(--line);
      }

      &[aria-invalid='true'] {
        border-color: var(--error);
      }
    }

    p {
      margin-top: 4px;
      color: var(--error);
      font-size: 13px;
    }
  `,
})
export class TimeField {
  readonly label = input.required<string>();
  readonly edge = input.required<'start' | 'end'>();
  readonly ms = input.required<number>();
  /** El otro límite de la frase, que no se puede cruzar. */
  readonly limit = input.required<number>();
  readonly stepped = output<number>();
  readonly typed = output<number>();

  protected readonly step = EDGE_STEP_MS;
  protected readonly edgeName = computed(() => (this.edge() === 'start' ? 'inicio' : 'final'));
  protected readonly errorId = computed(() => `cue-${this.edge()}-error`);
  protected readonly text = computed(() => formatTimecode(this.ms()));
  protected readonly error = linkedSignal({ source: this.ms, computation: () => '' });

  protected commit(field: HTMLInputElement): void {
    const value = parseTimecode(field.value);
    if (value === null) {
      this.error.set('Escribe el tiempo como mm:ss,mmm. Por ejemplo, 01:23,450.');
    } else if (this.edge() === 'start' && value >= this.limit()) {
      this.error.set(`Tiene que ser anterior al final, ${formatTimecode(this.limit())}.`);
    } else if (this.edge() === 'end' && value <= this.limit()) {
      this.error.set(`Tiene que ser posterior al inicio, ${formatTimecode(this.limit())}.`);
    } else {
      this.error.set('');
      // Si el valor no cambia, el enlace no reescribe lo tecleado.
      field.value = formatTimecode(value);
      this.typed.emit(value);
    }
  }

  protected revert(field: HTMLInputElement, event: Event): void {
    if (field.value === this.text() && !this.error()) return;
    event.preventDefault();
    field.value = this.text();
    this.error.set('');
  }
}

/** La parte desplegada de la frase elegida. */
@Component({
  selector: 'app-cue-editor',
  imports: [TimeField],
  template: `
    <textarea
      #area
      aria-label="Texto del subtítulo"
      [attr.lang]="langTag(subtitles.editing()?.language)"
      [rows]="lines()"
      [value]="cue().text"
      (input)="setText(area.value)"
      (blur)="subtitles.endTyping()"
    ></textarea>
    <div class="times">
      <app-time-field
        label="Empieza"
        edge="start"
        [ms]="cue().startMs"
        [limit]="cue().endMs"
        (stepped)="setEdge('start', cue().startMs + $event)"
        (typed)="setEdge('start', $event)"
      />
      <app-time-field
        label="Termina"
        edge="end"
        [ms]="cue().endMs"
        [limit]="cue().startMs"
        (stepped)="setEdge('end', cue().endMs + $event)"
        (typed)="setEdge('end', $event)"
      />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 0 8px 10px;
    }

    textarea {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--bg);
      color: var(--text);
      font: inherit;
      font-size: 15px;
      resize: none;
    }

    .times {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 8px;
    }
  `,
})
export class CueEditor {
  readonly trackKey = input.required<string>();
  readonly cue = input.required<Cue>();
  readonly changed = output<void>();

  protected readonly subtitles = inject(SubtitleStore);
  protected readonly langTag = langTag;
  private readonly injector = inject(Injector);
  protected readonly lines = computed(() =>
    Math.min(6, Math.max(2, this.cue().text.split('\n').length)),
  );

  protected setText(text: string): void {
    if (!this.current()) return;
    this.changed.emit();
    this.subtitles.setText(text);
  }

  protected setEdge(edge: 'start' | 'end', ms: number): void {
    // Al perder el foco, la selección puede haber pasado ya a otra frase.
    if (!this.current()) return;
    const focused = document.activeElement;
    this.changed.emit();
    this.subtitles.setEdge(edge, ms);
    // Si la frase cambia de sitio en la lista, el navegador puede soltar el foco.
    afterNextRender(
      () => {
        if (document.activeElement === document.body && focused instanceof HTMLElement) {
          focused.focus();
        }
      },
      { injector: this.injector },
    );
  }

  private current(): boolean {
    return (
      this.subtitles.editing()?.key === this.trackKey() &&
      this.subtitles.selectedCue()?.id === this.cue().id
    );
  }
}

/** Editor de la pista elegida: pestañas, guardado, búsqueda y lista de frases (RF-20 a RF-26). */
@Component({
  selector: 'app-editor-panel',
  imports: [CueRowView, CueEditor],
  templateUrl: './editor-panel.html',
  styleUrl: './editor-panel.scss',
  host: { role: 'complementary', 'aria-label': 'Editor de subtítulos' },
})
export class EditorPanel {
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly player = inject(PlayerStore);
  protected readonly isDirty = isDirty;
  protected readonly langTag = langTag;

  protected readonly editable = computed(() =>
    this.subtitles
      .tracks()
      .filter((track) => track.status !== 'image' && track.status !== 'missing'),
  );
  protected readonly editingKey = computed(() => this.subtitles.editing()?.key ?? null);
  protected readonly selectedUid = computed(() => {
    const id = this.subtitles.editing()?.selectedId;
    return id == null ? null : `${this.editingKey()}#${id}`;
  });
  protected readonly query = signal('');
  /** Frase que se está corrigiendo: no desaparece aunque deje de coincidir con la búsqueda. */
  private readonly pinned = linkedSignal<string, string | null>({
    source: this.query,
    computation: () => null,
  });

  private readonly originalStarts = computed(() => this.subtitles.editing()?.originalStarts);

  private readonly rows = linkedSignal<
    {
      key: string | null;
      cues: readonly Cue[];
      originals: ReadonlyMap<number, number> | undefined;
      pair: (cue: Cue) => string;
      overlaps: ReadonlySet<number>;
    },
    readonly CueRow[]
  >({
    source: () => ({
      key: this.editingKey(),
      cues: this.subtitles.editingCues(),
      originals: this.originalStarts(),
      pair: this.subtitles.pairing(),
      overlaps: this.subtitles.overlaps(),
    }),
    computation: ({ key, cues, originals, pair, overlaps }, previous) => {
      const old = new Map(previous?.value.map((row) => [row.uid, row]));
      return cues.map((cue, index) => {
        const row: CueRow = {
          uid: `${key}#${cue.id}`,
          id: cue.id,
          number: index + 1,
          start: formatClock(cue.startMs),
          text: plainText(cue.text),
          other: pair(cue),
          tag: movedTag(cue.startMs, originals?.get(cue.id)),
          overlaps: overlaps.has(cue.id),
        };
        const before = old.get(row.uid);
        return before && sameRow(before, row) ? before : row;
      });
    },
  });

  /** Las pistas visibles distintas de la editada: también se busca en ellas. */
  private readonly searchPairs = computed(() =>
    [this.subtitles.top(), this.subtitles.bottom()]
      .filter((track) => !!track && track.key !== this.editingKey())
      .map((track) => makePairing(trackCues(track))),
  );

  protected readonly shown = computed(() => {
    const rows = this.rows();
    const query = fold(this.query().trim());
    if (!query) return rows;
    const cues = this.subtitles.editingCues();
    const pairs = this.searchPairs();
    const pinned = this.pinned();
    return rows.filter(
      (row, index) =>
        row.uid === pinned ||
        fold(row.text).includes(query) ||
        pairs.some((pair) => fold(pair(cues[index])).includes(query)),
    );
  });

  private readonly selectedIndex = computed(() => {
    const uid = this.selectedUid();
    return this.shown().findIndex((row) => row.uid === uid);
  });
  /** Única fila a la que se llega con el tabulador; dentro de la lista, con las flechas. */
  protected readonly tabUid = linkedSignal(() =>
    this.selectedIndex() >= 0 ? this.selectedUid() : (this.shown()[0]?.uid ?? null),
  );

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    // Cubre los cambios de selección hechos fuera de la lista; no toca el foco.
    afterRenderEffect(() => {
      this.selectedUid();
      this.selectedIndex();
      const list = this.list()?.nativeElement;
      if (list) untracked(() => this.reveal(list));
    });
  }

  protected pick(id: number): void {
    const key = this.editingKey();
    if (key) this.subtitles.select(key, id, true);
  }

  protected pin(): void {
    this.pinned.set(this.selectedUid());
  }

  protected onListKeydown(event: KeyboardEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement) || !target.classList.contains('row')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const buttons = [...(this.list()?.nativeElement.querySelectorAll<HTMLElement>('.row') ?? [])];
    const from = buttons.indexOf(target);
    const to = {
      ArrowUp: from - 1,
      ArrowDown: from + 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const row = this.shown()[to];
    if (!row) return;
    this.tabUid.set(row.uid);
    buttons[to].focus();
  }

  private reveal(list: HTMLElement): void {
    const adjust = () => {
      const item = list.querySelector('li.selected');
      if (!item) return;
      const view = list.getBoundingClientRect();
      const box = item.getBoundingClientRect();
      if (box.bottom < view.top || box.top > view.bottom) {
        list.scrollTop += box.top - view.top - Math.max(0, (view.height - box.height) / 2);
      } else if (box.top < view.top) {
        list.scrollTop += box.top - view.top;
      } else if (box.bottom > view.bottom) {
        list.scrollTop += Math.min(box.top - view.top, box.bottom - view.bottom);
      }
    };
    adjust();
    // Las filas fuera de pantalla tienen altura estimada: al pintarse se corrige.
    requestAnimationFrame(adjust);
  }
}
