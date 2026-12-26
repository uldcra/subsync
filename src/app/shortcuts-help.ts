import { afterNextRender, Component, computed, ElementRef, inject } from '@angular/core';
import { shortcutHelp } from '../../core/shortcuts';
import { PlayerStore } from './player-store';
import { SubtitleStore } from './subtitle-store';

@Component({
  selector: 'app-shortcuts-help',
  template: `
    <h2>Atajos de teclado</h2>
    <dl>
      @for (shortcut of shortcuts(); track shortcut.label) {
        <div>
          <dt>{{ shortcut.label }}</dt>
          <dd>{{ shortcut.keys }}</dd>
        </div>
      }
    </dl>
    <p>No actúan mientras escribes en un campo.</p>
    <button
      type="button"
      class="btn btn-chip"
      [attr.aria-pressed]="subtitles.characterKeys()"
      (click)="subtitles.setCharacterKeys(!subtitles.characterKeys())"
    >
      Usar F, + y − como atajos
    </button>
  `,
  styles: `
    :host {
      position: absolute;
      top: 12px;
      right: 12px;
      z-index: 3;
      width: 380px;
      max-width: calc(100% - 24px);
      max-height: calc(100% - 24px - var(--controls-space, 0px));
      overflow-y: auto;
      padding: 16px 18px;
    }

    h2 {
      margin-bottom: 8px;
      font-size: 15px;
      font-weight: 600;
    }

    p {
      margin-top: 8px;
      color: var(--text-dim);
    }

    button {
      margin-top: 12px;
    }

    dl {
      margin: 0;
    }

    dl div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 6px 0;
    }

    dd {
      margin: 0;
      color: var(--text-dim);
      font: 13px var(--mono);
      white-space: nowrap;
    }
  `,
  host: {
    class: 'float',
    role: 'dialog',
    'aria-label': 'Atajos de teclado',
    tabindex: '-1',
  },
})
export class ShortcutsHelp {
  protected readonly subtitles = inject(SubtitleStore);
  private readonly mac = inject(PlayerStore).mac;
  /** Sin las que estén desactivadas. */
  protected readonly shortcuts = computed(() =>
    shortcutHelp(this.mac).filter((item) => !item.character || this.subtitles.characterKeys()),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => host.nativeElement.focus());
  }
}
