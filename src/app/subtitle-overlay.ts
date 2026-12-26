import { Component, computed, inject, input, type Signal } from '@angular/core';
import { plainText, splitWords, type WordChunk } from '../../core/words';
import type { Cue, Slot } from '../../shared/subtitles';
import { langTag } from './lang-tag';
import { PlayerStore } from './player-store';
import { SubtitleStore, type Track } from './subtitle-store';
import { VocabularyStore } from './vocabulary-store';
import { Workspace } from './workspace';

interface Style {
  readonly italic: boolean;
  readonly bold: boolean;
}
type Run = Style & { readonly text: string };

interface Line {
  readonly runs: readonly Run[];
  readonly words: readonly (WordChunk & Style)[];
}

interface Phrase {
  readonly track: Track;
  readonly cue: Cue;
  readonly lines: readonly Line[];
}

/** `<i>` y `<b>` se convierten en estilo; el resto de etiquetas se quita. Nunca se inserta HTML. */
function styledRuns(text: string): Run[][] {
  let italic = false;
  let bold = false;
  return text.split('\n').map((line) => {
    const runs: Run[] = [];
    for (const part of line.split(/(<\/?[ib]\s*>)/i)) {
      const tag = /^<(\/?)([ib])\s*>$/i.exec(part);
      if (tag) {
        if (tag[2].toLowerCase() === 'i') italic = !tag[1];
        else bold = !tag[1];
        continue;
      }
      const plain = plainText(part);
      if (plain) runs.push({ text: plain, italic, bold });
    }
    return runs;
  });
}

/** Cada palabra toma el estilo de su primera letra. */
function styledWords(runs: readonly Run[]): Line['words'] {
  const line = runs.map((run) => run.text).join('');
  let cursor = 0;
  return splitWords(line).map((chunk) => {
    const at = line.indexOf(chunk.text, cursor);
    cursor = at + chunk.text.length;
    let end = 0;
    const { italic, bold } = runs.find((run) => (end += run.text.length) > at) ?? runs[0];
    return { ...chunk, italic, bold };
  });
}

const phrases = (track: Track | null, cues: readonly Cue[]): Phrase[] =>
  track
    ? cues.map((cue) => ({
        track,
        cue,
        lines: styledRuns(cue.text)
          .map((runs) => ({ runs, words: styledWords(runs) }))
          .filter((line) => line.words.length),
      }))
    : [];

const sameCues = (a: readonly Cue[], b: readonly Cue[]): boolean =>
  a.length === b.length && a.every((cue, index) => cue === b[index]);

/** Subtítulos sobre el vídeo: se corrigen con el editor abierto y se consultan sin él (D-01). */
@Component({
  selector: 'app-subtitle-overlay',
  template: `
    <div class="layer" [class.shifted]="shiftForPanel()" [style.font-size.px]="26 * store.size()">
      @for (zone of zones; track zone.slot) {
        <div class="zone">
          @for (phrase of zone.phrases(); track phrase.cue.id) {
            @if (editing()) {
              <button
                type="button"
                class="whole"
                title="Pulsa para corregirlo"
                [class.selected]="isSelected(phrase)"
                [attr.aria-current]="isSelected(phrase) ? 'true' : null"
                [attr.lang]="langTag(phrase.track.language)"
                [style.color]="phrase.track.color"
                (click)="correct(phrase)"
              >
                @for (line of phrase.lines; track $index) {
                  <span class="line">
                    @for (run of line.runs; track $index) {
                      <span [class.italic]="run.italic" [class.bold]="run.bold">{{
                        run.text
                      }}</span>
                    }
                  </span>
                }
              </button>
            } @else {
              <div
                class="split"
                [attr.lang]="langTag(phrase.track.language)"
                [style.color]="phrase.track.color"
                [style.--track]="phrase.track.color"
              >
                @for (line of phrase.lines; track $index) {
                  <div class="words">
                    @for (chunk of line.words; track $index) {
                      @if (chunk.word; as word) {
                        <button
                          type="button"
                          class="word"
                          title="Consultar esta palabra"
                          [class.italic]="chunk.italic"
                          [class.bold]="chunk.bold"
                          [class.consulted]="isConsulted(phrase, word)"
                          (click)="consult(phrase, word)"
                        >
                          {{ chunk.text }}
                        </button>
                      } @else {
                        <span class="word">{{ chunk.text }}</span>
                      }
                    }
                  </div>
                }
              </div>
            }
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      bottom: var(--controls-space, 0px);
      z-index: 1;
      overflow: hidden;
      pointer-events: none;
      container-type: inline-size;
    }

    .layer {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      padding: 24px 24px 28px;
      font-weight: 500;
      line-height: 1.3;
      text-align: center;
    }

    // Solo si, apartado el panel de pistas, queda sitio para leer.
    @container (min-width: 860px) {
      .layer.shifted {
        padding-right: 516px;
      }
    }

    .zone {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }

    .whole,
    .split {
      max-width: 100%;
      border-radius: 5px;
      background: rgb(0 0 0 / 76%);
      pointer-events: auto;
    }

    .whole {
      padding: 6px 16px;
      border: 2px solid transparent;
      font-weight: inherit;
      line-height: inherit;
      cursor: pointer;

      &.selected {
        border-color: var(--focus);
      }

      // Por dentro de la caja oscura: sobre un vídeo claro el foco no se vería.
      &:focus-visible {
        outline-offset: -6px;
      }
    }

    .line {
      display: block;
    }

    .split {
      padding: 6px 12px;
    }

    .words {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
    }

    .word {
      min-width: 24px;
      min-height: 24px;
      padding: 0 4px;
      border: 0;
      border-radius: 4px;
      background: transparent;
      font-weight: inherit;
      line-height: inherit;
    }

    button.word {
      cursor: pointer;

      &:hover {
        background: rgb(255 255 255 / 18%);
      }

      &.consulted {
        background: var(--track);
        color: var(--bg);
      }
    }

    .italic {
      font-style: italic;
    }

    .bold {
      font-weight: 600;
    }

    @media (forced-colors: active) {
      .whole {
        border-color: Canvas;

        &.selected {
          border-color: Highlight;
        }
      }

      button.word.consulted {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
  `,
})
export class SubtitleOverlay {
  /** Con el panel de pistas abierto, el texto se aparta para no quedar debajo. */
  readonly shiftForPanel = input(false);

  protected readonly store = inject(SubtitleStore);
  protected readonly langTag = langTag;
  private readonly player = inject(PlayerStore);
  private readonly vocabulary = inject(VocabularyStore);
  private readonly workspace = inject(Workspace);

  // En pantalla completa el editor no se ve, así que no se puede corregir en él.
  protected readonly editing = computed(
    () => this.workspace.side() === 'editor' && !this.player.fullscreen(),
  );
  protected readonly zones: readonly {
    readonly slot: Slot;
    readonly phrases: Signal<Phrase[]>;
  }[] = [
    this.zone('top', this.store.top, this.store.activeTop),
    this.zone('bottom', this.store.bottom, this.store.activeBottom),
  ];

  protected isSelected({ track, cue }: Phrase): boolean {
    return this.store.editing()?.key === track.key && track.selectedId === cue.id;
  }

  protected isConsulted({ track, cue }: Phrase, word: string): boolean {
    const card = this.vocabulary.card();
    return card?.trackKey === track.key && card.cueId === cue.id && card.word === word;
  }

  protected correct({ track, cue }: Phrase): void {
    void this.player.send({ type: 'pause' });
    this.store.select(track.key, cue.id);
  }

  protected consult({ track, cue }: Phrase, word: string): void {
    void this.vocabulary.lookup(word, cue, track);
  }

  private zone(slot: Slot, track: Signal<Track | null>, active: Signal<readonly Cue[]>) {
    // La lista activa es nueva en cada aviso de posición aunque no cambie nada.
    const cues = computed(() => active(), { equal: sameCues });
    return { slot, phrases: computed(() => phrases(track(), cues())) };
  }
}
