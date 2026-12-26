import { Component, computed, effect, ElementRef, inject, viewChild } from '@angular/core';
import { SubtitleStore } from './subtitle-store';

/** Ofrece recuperar los cambios que quedaron tras un cierre inesperado (RF-53). */
@Component({
  selector: 'app-recovery-dialog',
  template: `
    <dialog
      #dialog
      aria-labelledby="recovery-title"
      aria-describedby="recovery-text"
      (keydown.escape)="$event.preventDefault()"
      (cancel)="$event.preventDefault()"
      (close)="open()"
    >
      <h2 id="recovery-title">Recuperar cambios</h2>
      <p id="recovery-text">
        SubSync se cerró sin guardar. Hay cambios pendientes de este vídeo en:
      </p>
      <ul>
        @for (name of names(); track $index) {
          <li>{{ name }}</li>
        }
      </ul>
      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          autofocus
          (click)="subtitles.acceptRecovery()"
        >
          Recuperar
        </button>
        <button type="button" class="btn" (click)="subtitles.discardRecovery()">Descartar</button>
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

    ul {
      margin: 8px 0 0;
      padding-left: 20px;
      overflow-wrap: anywhere;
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
export class RecoveryDialog {
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly names = computed(
    () => this.subtitles.recoverable()?.tracks.map((track) => track.name) ?? [],
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => this.open());
  }

  /** Abierto mientras haya algo que decidir, aunque el navegador intente cerrarlo. */
  protected open(): void {
    const pending = !!this.subtitles.recoverable();
    const dialog = this.dialog().nativeElement;
    if (pending && !dialog.open) dialog.showModal();
    else if (!pending && dialog.open) dialog.close();
  }
}
