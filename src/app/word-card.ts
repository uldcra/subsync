import { afterRenderEffect, Component, ElementRef, inject, viewChild } from '@angular/core';
import { langTag } from './lang-tag';
import { VocabularyStore } from './vocabulary-store';

/** Ficha de la palabra consultada (RF-60). */
@Component({
  selector: 'app-word-card',
  template: `
    @if (vocabulary.card(); as card) {
      <div class="head">
        <h2 [attr.lang]="langTag(card.entry.language)">{{ card.word }}</h2>
        <span class="dim">{{ card.languageName }}</span>
      </div>
      <p class="phrase" [attr.lang]="langTag(card.entry.language)">{{ card.entry.phrase }}</p>
      <p class="dim">Guardada en tu vocabulario</p>
      <p id="word-card-online" class="dim small">
        El diccionario se abre en el navegador y necesita conexión a internet.
      </p>
      <div class="actions">
        <a [href]="card.url" target="_blank" rel="noopener" aria-describedby="word-card-online">
          Ver significado en internet
        </a>
        <button #resumeButton type="button" class="btn btn-primary" (click)="resume()">
          Seguir viendo
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      position: absolute;
      top: 50%;
      left: 50%;
      z-index: 3;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 380px;
      max-width: calc(100% - 32px);
      max-height: calc(100% - 24px);
      overflow-y: auto;
      padding: 18px 20px;
      transform: translate(-50%, -50%);
    }

    .head,
    .actions {
      display: flex;
      justify-content: space-between;
      gap: 8px 12px;
    }

    .head {
      align-items: baseline;
    }

    .actions {
      flex-wrap: wrap;
      align-items: center;
    }

    h2 {
      overflow-wrap: anywhere;
      font-size: 26px;
      font-weight: 600;
      line-height: 1.2;
    }

    .phrase {
      font-size: 15px;
    }

    .dim {
      color: var(--text-dim);
    }

    .small {
      font-size: 13px;
    }

    a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      color: var(--focus);
    }
  `,
  host: {
    class: 'float',
    role: 'dialog',
    '[attr.aria-label]': "'Palabra consultada: ' + (vocabulary.card()?.word ?? '')",
  },
})
export class WordCard {
  protected readonly vocabulary = inject(VocabularyStore);
  protected readonly langTag = langTag;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly resumeButton = viewChild<ElementRef<HTMLButtonElement>>('resumeButton');

  constructor() {
    // El foco entra al abrir y al consultar otra palabra.
    afterRenderEffect(() => {
      if (this.vocabulary.card()) this.resumeButton()?.nativeElement.focus();
    });
  }

  protected resume(): void {
    // La ficha desaparece: el foco vuelve a la zona principal y Espacio sigue pausando.
    const main = this.host.nativeElement.closest<HTMLElement>('main');
    this.vocabulary.resume();
    main?.focus();
  }
}
