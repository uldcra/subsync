import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { scaleCues, SPEED_CASES } from '../../core/cues';
import { formatClock } from '../../core/time';
import { SubtitleStore, trackCues } from './subtitle-store';

/** Convierte los tiempos entre velocidades de vídeo (RF-36). */
@Component({
  selector: 'app-speed-dialog',
  template: `
    <dialog
      #dialog
      aria-labelledby="speed-title"
      aria-describedby="speed-text"
      (keydown.escape)="cancel($event)"
      (cancel)="cancel($event)"
      (close)="onClose()"
    >
      <h2 id="speed-title">Convertir velocidad</h2>
      <p id="speed-text">
        Sirve cuando los subtítulos empiezan bien y se van separando del audio poco a poco.
      </p>
      <label for="speed-case">Velocidad</label>
      <select #select id="speed-case" autofocus (change)="chosen.set(select.selectedIndex)">
        @for (option of cases; track option.label) {
          <option [selected]="$index === chosen()">{{ option.label }}</option>
        }
      </select>
      <p aria-live="polite">{{ preview() }}</p>
      <p>{{ target() }}</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" (click)="convert()">Convertir</button>
        <button type="button" class="btn btn-plain" (click)="open.set(false)">Cancelar</button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      width: 440px;
      max-width: calc(100% - 32px);
      padding: 18px 20px;
      border: 0;
      border-radius: 8px;
      background: var(--float);
      box-shadow: 0 12px 32px rgb(0 0 0 / 50%);
      color: var(--text);

      &::backdrop {
        background: rgb(0 0 0 / 60%);
      }
    }

    h2 {
      margin-bottom: 8px;
      font-size: 18px;
      font-weight: 600;
    }

    p {
      overflow-wrap: anywhere;
    }

    label {
      display: block;
      margin: 12px 0 4px;
    }

    select {
      width: 100%;
      height: 44px;
      margin-bottom: 12px;
      padding: 0 8px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--bar);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 16px;
    }
  `,
})
export class SpeedDialog {
  private readonly subtitles = inject(SubtitleStore);

  readonly open = model(false);
  protected readonly cases = SPEED_CASES;
  protected readonly chosen = signal(0);

  /** La frase de la pista editada que más tarde empieza, antes y después. */
  protected readonly preview = computed(() => {
    const cues = trackCues(this.subtitles.editing());
    const last = cues.at(-1);
    if (!last) return '';
    const [scaled] = scaleCues([last], SPEED_CASES[this.chosen()].factor);
    return `La última frase pasa de ${formatClock(last.startMs)} a ${formatClock(scaled.startMs)}.`;
  });
  protected readonly target = computed(() => {
    const track = this.subtitles.editing();
    const partner = this.subtitles.partner();
    if (!track) return '';
    return partner
      ? `Se aplica a las pistas ${track.name} y ${partner.name}.`
      : `Se aplica a la pista ${track.name}.`;
  });

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: Element | null = null;

  constructor() {
    effect(() => {
      const open = this.open();
      const dialog = this.dialog().nativeElement;
      if (open && !dialog.open) {
        this.opener = untracked(() => document.activeElement);
        dialog.showModal();
      } else if (!open && dialog.open) {
        dialog.close();
      }
    });
  }

  protected convert(): void {
    this.subtitles.convertSpeed(SPEED_CASES[this.chosen()].factor);
    this.open.set(false);
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.open.set(false);
  }

  /** También si el navegador lo cierra por su cuenta. El foco vuelve a quien lo abrió. */
  protected onClose(): void {
    this.open.set(false);
    if (this.opener instanceof HTMLElement) this.opener.focus();
  }
}
