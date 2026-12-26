import { Component, computed, inject, input, output } from '@angular/core';
import { PlayerStore } from './player-store';
import { SubtitleStore } from './subtitle-store';

@Component({
  selector: 'app-header',
  template: `
    <header>
      <h1 [title]="title()">{{ title() }}</h1>
      <span class="summary">{{ subtitles.summary() }}</span>
      <button
        #shortcuts
        type="button"
        class="btn btn-plain"
        aria-haspopup="dialog"
        [attr.aria-expanded]="shortcutsOpen()"
        (click)="shortcutsRequested.emit(shortcuts)"
      >
        Atajos
      </button>
      <button type="button" class="btn" (click)="store.openDialog()">Abrir vídeo</button>
    </header>
  `,
  styles: `
    :host {
      display: block;
    }

    :host([hidden]) {
      display: none;
    }

    header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 6px 16px;
      background: var(--bar);
    }

    .summary {
      flex: 1;
      color: var(--text-dim);
      white-space: nowrap;
    }

    h1 {
      min-width: 0;
      overflow: hidden;
      font-size: 15px;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class HeaderBar {
  readonly shortcutsOpen = input.required<boolean>();
  readonly shortcutsRequested = output<HTMLElement>();

  protected readonly store = inject(PlayerStore);
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly title = computed(() => this.store.state().fileName || 'SubSync');
}
