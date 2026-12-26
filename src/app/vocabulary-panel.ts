import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { formatClock } from '../../core/time';
import type { VocabularyEntry } from '../../shared/subtitles';
import { langTag } from './lang-tag';
import { VocabularyStore } from './vocabulary-store';

const DAY = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const DAY_AND_YEAR = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'hoy';
  return (date.getFullYear() === now.getFullYear() ? DAY : DAY_AND_YEAR).format(date);
}

/** Historial de palabras consultadas (RF-61 a RF-65). */
@Component({
  selector: 'app-vocabulary-panel',
  template: `
    <div class="head">
      <h2 tabindex="-1">Vocabulario</h2>
      <div class="filters" role="group" aria-label="Qué palabras ver">
        <button
          type="button"
          class="btn btn-chip"
          [attr.aria-pressed]="!all()"
          (click)="all.set(false)"
        >
          Este vídeo
        </button>
        <button
          type="button"
          class="btn btn-chip"
          [attr.aria-pressed]="all()"
          (click)="all.set(true)"
        >
          Todos los vídeos
        </button>
      </div>
    </div>

    <div class="list">
      @if (rows().length) {
        <ul>
          @for (row of rows(); track row.entry.id) {
            <li>
              <div class="text">
                <div class="word" [attr.lang]="row.lang">{{ row.entry.word }}</div>
                <div [attr.lang]="row.lang">{{ row.entry.phrase }}</div>
                <div class="where">{{ row.where }}</div>
                <button
                  type="button"
                  class="go"
                  [attr.aria-label]="row.goLabel + ', palabra ' + row.entry.word"
                  (click)="vocabulary.goTo(row.entry)"
                >
                  {{ row.goLabel }}
                </button>
              </div>
              <button
                type="button"
                class="btn btn-icon delete"
                [attr.aria-label]="'Borrar ' + row.entry.word"
                [title]="'Borrar ' + row.entry.word"
                (click)="removeOne(row.entry, $index)"
              >
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  stroke="currentColor"
                  stroke-width="1.8"
                >
                  <path d="M1 1l10 10M11 1L1 11" />
                </svg>
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="empty">
          @if (!all() && !vocabulary.videoId()) {
            Abre un vídeo para ver sus palabras, o elige «Todos los vídeos».
          } @else {
            Pulsa una palabra de los subtítulos y aparecerá aquí con su frase.
          }
        </p>
      }
    </div>

    <div class="foot">
      <p>
        Solo se guarda en este equipo, en la carpeta de datos de SubSync.
        @if (vocabulary.dataPath()) {
          Carpeta: <span class="path">{{ vocabulary.dataPath() }}</span>
        }
        <br />Si la borras, pierdes el vocabulario, las preferencias y lo recordado de cada vídeo.
        Tus vídeos y subtítulos no se borran.
      </p>
      <button
        type="button"
        class="btn btn-plain"
        [disabled]="!rows().length"
        (click)="clear($event)"
        (blur)="sure.set(false)"
      >
        {{ clearLabel() }}
      </button>
      <span class="sr-only" role="status">{{ warning() }}</span>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      background: #1c1f23;
    }

    .head {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 16px;
      background: #262a2f;
    }

    h2 {
      font-size: 16px;
      font-weight: 600;
    }

    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 4px 16px;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 44px;
      align-items: start;
      padding: 12px 0;
      border-bottom: 1px solid #343940;
    }

    .text {
      overflow-wrap: anywhere;
    }

    .word {
      font-size: 18px;
      font-weight: 600;
    }

    .where {
      margin-top: 2px;
      color: var(--text-dim);
      font-size: 13px;
    }

    .go {
      min-height: 44px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--focus);
      cursor: pointer;
    }

    .empty {
      padding-top: 8px;
      color: var(--text-dim);
    }

    .foot {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 8px 16px 6px;
      background: #262a2f;

      p {
        color: var(--text-dim);
        font-size: 13px;
      }

      button {
        align-self: flex-end;
      }
    }

    .path {
      font-family: var(--mono);
      font-size: 12px;
      overflow-wrap: anywhere;
      user-select: text;
    }
  `,
  host: { role: 'region', 'aria-label': 'Vocabulario' },
})
export class VocabularyPanel {
  protected readonly vocabulary = inject(VocabularyStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly all = signal(false);
  private readonly shown = computed(() => {
    const entries = this.vocabulary.entries();
    const video = this.vocabulary.videoId();
    return this.all() ? entries : entries.filter((entry) => entry.videoId === video);
  });
  protected readonly rows = computed(() => {
    const video = this.vocabulary.videoId();
    return this.shown().map((entry) => {
      const here = entry.videoId === video;
      const day = formatDay(entry.createdAt);
      return {
        entry,
        lang: langTag(entry.language),
        where: here ? day : `${entry.videoName}, ${day}`,
        goLabel: `${here ? 'Ir a' : 'Abrir en'} ${formatClock(entry.positionMs)}`,
      };
    });
  });
  /** A la espera de la segunda pulsación. Si cambia lo que se ve, se vuelve a empezar. */
  protected readonly sure = linkedSignal({ source: this.shown, computation: () => false });
  protected readonly clearLabel = computed(() => {
    if (this.sure()) return 'Pulsa otra vez para borrar';
    return this.all() ? 'Borrar todo' : 'Borrar las de este vídeo';
  });
  protected readonly warning = computed(() => {
    if (!this.sure()) return '';
    const count = this.shown().length;
    return `Se ${count === 1 ? 'borrará 1 palabra' : `borrarán ${count} palabras`}. Pulsa otra vez para confirmar.`;
  });

  protected async removeOne(entry: VocabularyEntry, index: number): Promise<void> {
    await this.vocabulary.remove([entry.id]);
    this.restoreFocus(index);
  }

  protected async clear(event: MouseEvent): Promise<void> {
    // Un doble clic no vale como confirmación.
    if (event.detail > 1) return;
    if (!this.sure()) {
      this.sure.set(true);
      return;
    }
    await this.vocabulary.remove(this.shown().map((entry) => entry.id));
    this.restoreFocus(0);
  }

  /** Lo que tenía el foco ha desaparecido: pasa a la entrada que ocupa su sitio. */
  private restoreFocus(index: number): void {
    afterNextRender(
      () => {
        const element = this.host.nativeElement;
        const buttons = element.querySelectorAll<HTMLElement>('.delete');
        const next = buttons[Math.min(index, buttons.length - 1)];
        (next ?? element.querySelector<HTMLElement>('h2'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
