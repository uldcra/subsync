import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { trackLabels } from '../../core/tracks';
import { SPEEDS, type Speed } from '../../shared/player';
import { PlayerStore } from './player-store';
import { SubtitleStore } from './subtitle-store';
import { Workspace, type Side } from './workspace';

interface Item {
  readonly label: string;
  readonly hint?: string;
  readonly main?: boolean;
  readonly run: () => void;
}

const MARGIN = 8;

/** Menú del botón derecho: solo ofrece lo que se puede hacer en ese momento (RF-70). */
@Component({
  selector: 'app-context-menu',
  template: `
    <!-- Recoge la pulsación de fuera para que no llegue al vídeo. -->
    <div
      class="backdrop"
      aria-hidden="true"
      (click)="close()"
      (contextmenu)="$event.preventDefault(); close()"
    ></div>
    <div
      #menu
      class="float menu"
      role="menu"
      tabindex="-1"
      aria-label="Acciones"
      [style.left.px]="position().x"
      [style.top.px]="position().y"
      (contextmenu)="$event.preventDefault()"
    >
      @for (item of items(); track $index) {
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          class="item"
          [class.main]="item.main"
          (click)="choose(item.run)"
        >
          <span>{{ item.label }}</span>
          @if (item.hint) {
            <span class="hint">{{ item.hint }}</span>
          }
        </button>
      }
      @if (player.ready()) {
        <div role="group" aria-label="Velocidad">
          <div class="caption" aria-hidden="true">Velocidad</div>
          <div class="speeds">
            @for (option of speeds; track option.value) {
              <button
                type="button"
                role="menuitemradio"
                tabindex="-1"
                class="speed"
                [attr.aria-checked]="option.value === speed()"
                [attr.aria-label]="option.label + ' veces'"
                (click)="choose(setSpeed(option.value))"
              >
                {{ option.label }}
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 8;
    }

    .menu {
      position: fixed;
      z-index: 9;
      width: 360px;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      overflow-y: auto;
      padding: 6px;
    }

    .item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      min-height: 44px;
      padding: 0 12px;
      border: 0;
      border-radius: 5px;
      background: transparent;
      text-align: left;
      cursor: pointer;
    }

    .main {
      background: #3d434b;
    }

    .item:hover,
    .item:focus-visible,
    .speed:hover:not([aria-checked='true']) {
      background: rgb(255 255 255 / 12%);
    }

    :focus-visible {
      outline-offset: -2px;
    }

    .hint {
      overflow: hidden;
      color: var(--text-dim);
      font-size: 12px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .caption {
      padding: 8px 12px 2px;
      color: var(--text-dim);
      font-size: 13px;
    }

    .speeds {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      padding: 0 4px;
    }

    .speed {
      height: 44px;
      padding: 0;
      border: 0;
      border-radius: 5px;
      background: transparent;
      font-size: 13px;
      cursor: pointer;

      &[aria-checked='true'] {
        background: var(--text);
        color: var(--bg);

        // El azul del foco no contrasta sobre el fondo claro.
        &:focus-visible {
          outline-color: var(--bg);
          outline-offset: -4px;
        }
      }
    }

    @media (forced-colors: active) {
      .speed[aria-checked='true'] {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;

        &:focus-visible {
          outline-color: HighlightText;
        }
      }
    }
  `,
  host: { '(document:keydown)': 'onKeydown($event)', '(window:blur)': 'close()' },
})
export class ContextMenu {
  readonly tracksRequested = output<void>();

  protected readonly player = inject(PlayerStore);
  private readonly subtitles = inject(SubtitleStore);
  private readonly workspace = inject(Workspace);

  protected readonly speeds = SPEEDS.map((value) => ({
    value,
    label: String(value).replace('.', ','),
  }));
  protected readonly speed = computed(() => this.player.state().speed);
  protected readonly position = signal({ x: 0, y: 0 });

  /** La frase que se veía al abrir el menú: la que está en pantalla puede cambiar después. */
  private readonly phrase = computed(() => {
    this.workspace.menu();
    return untracked(() => {
      for (const [track, cues] of [
        [this.subtitles.bottom(), this.subtitles.activeBottom()],
        [this.subtitles.top(), this.subtitles.activeTop()],
      ] as const) {
        if (track && cues.length) return { key: track.key, id: cues[0].id };
      }
      return null;
    });
  });

  private readonly audioName = computed(() => {
    const tracks = this.player.state().audioTracks;
    const index = tracks.findIndex((track) => track.id === this.player.state().audioTrackId);
    return index < 0 ? '' : `Audio: ${trackLabels(tracks)[index]}`;
  });

  protected readonly items = computed((): readonly Item[] => {
    const side = this.workspace.side();
    const vocabulary: Item = {
      label: side === 'vocabulary' ? 'Cerrar el vocabulario' : 'Ver vocabulario',
      run: () => this.toggleSide('vocabulary'),
    };
    if (!this.player.ready()) {
      return [
        { label: 'Abrir vídeo…', main: true, run: () => this.player.openDialog() },
        vocabulary,
      ];
    }
    const items: Item[] = [];
    const phrase = this.phrase();
    if (phrase) {
      items.push({
        label: 'Corregir este subtítulo',
        main: true,
        run: () => this.correct(phrase.key, phrase.id),
      });
    }
    items.push(
      {
        label: 'Audio y subtítulos…',
        hint: this.audioName(),
        run: () => this.tracksRequested.emit(),
      },
      {
        label: 'Importar subtítulos…',
        hint: '.srt',
        run: () => void this.subtitles.importFiles(),
      },
    );
    if (this.subtitles.top() || this.subtitles.bottom()) {
      items.push({
        label: this.subtitles.visible() ? 'Ocultar subtítulos' : 'Mostrar subtítulos',
        run: () => this.subtitles.visible.update((visible) => !visible),
      });
    }
    // En pantalla completa el panel no se ve: «Abrir» sale de ella.
    const editorOpen = side === 'editor' && !this.player.fullscreen();
    items.push(
      {
        label: editorOpen ? 'Cerrar el editor' : 'Abrir el editor',
        run: () => {
          if (editorOpen) this.workspace.side.set(null);
          else if (phrase) this.correct(phrase.key, phrase.id);
          else this.toggleSide('editor');
        },
      },
      vocabulary,
    );
    return items;
  });

  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');
  /** Quién tenía el foco antes de abrir: se le devuelve al cerrar. */
  private readonly opener = document.activeElement;

  constructor() {
    afterRenderEffect(() => {
      const at = this.workspace.menu();
      if (at) untracked(() => this.place(at.x, at.y));
    });
    // Si se cierra desde fuera (cambio de vídeo, por ejemplo), el foco no se pierde.
    inject(DestroyRef).onDestroy(() => {
      if (document.activeElement === document.body) this.restoreFocus();
    });
  }

  protected close(): void {
    if (!this.workspace.menu()) return;
    this.restoreFocus();
    this.workspace.menu.set(null);
  }

  protected choose(run: () => void): void {
    this.close();
    run();
  }

  protected setSpeed(speed: Speed): () => void {
    return () => void this.player.send({ type: 'setSpeed', speed });
  }

  protected onKeydown(event: KeyboardEvent): void {
    const buttons = [...this.menu().nativeElement.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const count = buttons.length;
    let to: number;
    switch (event.key) {
      case 'Escape':
      case 'Tab':
        event.preventDefault();
        this.close();
        return;
      case 'ArrowDown':
      case 'ArrowRight':
        to = (at + 1) % count;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        to = at <= 0 ? count - 1 : at - 1;
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons[to]?.focus();
  }

  private place(x: number, y: number): void {
    const menu = this.menu().nativeElement;
    const fit = (at: number, size: number, room: number) =>
      Math.max(MARGIN, Math.min(at, room - size - MARGIN));
    const next = {
      x: fit(x, menu.offsetWidth, window.innerWidth),
      y: fit(y, menu.offsetHeight, window.innerHeight),
    };
    this.position.set(next);
    // Ya en su sitio, para que enfocar no desplace nada.
    menu.style.left = `${next.x}px`;
    menu.style.top = `${next.y}px`;
    menu.querySelector('button')?.focus();
  }

  private toggleSide(side: Side): void {
    if (this.player.fullscreen()) {
      this.player.toggleFullscreen();
      this.workspace.side.set(side);
    } else {
      this.workspace.toggleSide(side);
    }
  }

  private correct(key: string, cueId: number): void {
    if (!this.player.paused()) this.player.togglePlay();
    this.subtitles.select(key, cueId);
    if (this.player.fullscreen()) this.player.toggleFullscreen();
    this.workspace.side.set('editor');
  }

  private restoreFocus(): void {
    if (this.opener instanceof HTMLElement && this.opener.isConnected) this.opener.focus();
  }
}
