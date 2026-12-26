import { Component, computed, effect, ElementRef, inject, viewChild } from '@angular/core';
import { SubtitleStore } from './subtitle-store';

const list = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

/** Pregunta qué hacer con los cambios sin guardar (RF-52). */
@Component({
  selector: 'app-unsaved-dialog',
  template: `
    <dialog
      #dialog
      aria-labelledby="unsaved-title"
      aria-describedby="unsaved-text"
      (keydown.escape)="cancel($event)"
      (cancel)="cancel($event)"
      (close)="onClose()"
    >
      <h2 id="unsaved-title">Cambios sin guardar</h2>
      <p id="unsaved-text">{{ text() }}</p>
      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          autofocus
          (click)="subtitles.answerUnsaved('save')"
        >
          Guardar
        </button>
        <button type="button" class="btn" (click)="subtitles.answerUnsaved('discard')">
          Descartar
        </button>
        <button type="button" class="btn btn-plain" (click)="subtitles.answerUnsaved('cancel')">
          Cancelar
        </button>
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

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 16px;
    }
  `,
})
export class UnsavedDialog {
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly text = computed(() => {
    const names = this.subtitles.unsavedPrompt()?.names ?? [];
    return names.length === 1
      ? `La pista ${names[0]} tiene cambios sin guardar.`
      : `Las pistas ${list.format(names)} tienen cambios sin guardar.`;
  });

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const open = !!this.subtitles.unsavedPrompt();
      const dialog = this.dialog().nativeElement;
      if (open && !dialog.open) dialog.showModal();
      else if (!open && dialog.open) dialog.close();
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.subtitles.answerUnsaved('cancel');
  }

  /** El navegador puede cerrar el diálogo por su cuenta: cuenta como cancelar. */
  protected onClose(): void {
    // Este aviso llega tarde: puede haber ya otra pregunta abierta.
    if (!this.dialog().nativeElement.open && this.subtitles.unsavedPrompt()) {
      this.subtitles.answerUnsaved('cancel');
    }
  }
}
