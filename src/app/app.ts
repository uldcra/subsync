import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ElementRef,
} from '@angular/core';
import { shortcutFor, type FocusKind } from '../../core/shortcuts';
import type { PlayerStatus } from '../../shared/player';
import { ErrorNotice } from './error-notice';
import { FileDrop } from './file-drop';
import { HeaderBar } from './header-bar';
import { idleTimer } from './idle';
import { PlayerControls } from './player-controls';
import { PlayerStore } from './player-store';
import { ShortcutsHelp } from './shortcuts-help';
import { TracksPanel } from './tracks-panel';
import { VideoStage } from './video-stage';
import { WelcomeScreen } from './welcome-screen';
import { ContextMenu } from './context-menu';
import { EditorPanel } from './editor-panel';
import { MessageBar } from './message-bar';
import { RecoveryDialog } from './recovery-dialog';
import { SubtitleOverlay } from './subtitle-overlay';
import { Timeline } from './timeline';
import { UnsavedDialog } from './unsaved-dialog';
import { VocabularyPanel } from './vocabulary-panel';
import { WordCard } from './word-card';
import { SubtitleStore } from './subtitle-store';
import { VocabularyStore } from './vocabulary-store';
import { Workspace } from './workspace';

type Panel = 'tracks' | 'shortcuts';

const IDLE_MS = 3000;
const SEEK_STEP_MS = 5000;

function focusKind(element: Element | null): FocusKind {
  if (element instanceof HTMLInputElement) return element.type === 'range' ? 'slider' : 'text';
  if (element instanceof HTMLTextAreaElement) return 'text';
  if (element instanceof HTMLSelectElement) return 'select';
  if (element instanceof HTMLButtonElement || element instanceof HTMLAnchorElement) return 'button';
  return 'other';
}

/** El foco que se ve y está en los controles impide que se escondan. */
const focusInControls = (): boolean => {
  const element = document.activeElement;
  return !!element?.closest('app-player-controls') && element.matches(':focus-visible');
};

@Component({
  selector: 'app-root',
  imports: [
    ErrorNotice,
    HeaderBar,
    PlayerControls,
    ShortcutsHelp,
    TracksPanel,
    VideoStage,
    WelcomeScreen,
    ContextMenu,
    EditorPanel,
    MessageBar,
    RecoveryDialog,
    SubtitleOverlay,
    Timeline,
    UnsavedDialog,
    VocabularyPanel,
    WordCard,
  ],
  hostDirectives: [FileDrop],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '[class.fullscreen]': 'store.fullscreen()',
    '[class.idle]': 'controlsHidden()',
    '(document:keydown)': 'onKeydown($event)',
    '(document:mousemove)': 'idle.wake()',
    '(document:mousedown)': 'idle.wake()',
    '(document:wheel)': 'idle.wake()',
    '(document:contextmenu)': 'onContextMenuKey($event)',
    '(focusin)': 'onFocusIn($event)',
  },
})
export class App {
  protected readonly store = inject(PlayerStore);
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly vocabulary = inject(VocabularyStore);
  protected readonly workspace = inject(Workspace);
  protected readonly drop = inject(FileDrop);
  protected readonly idle = idleTimer(IDLE_MS, focusInControls);

  // El panel de pistas solo tiene sentido con un vídeo listo.
  protected readonly panel = linkedSignal<PlayerStatus, Panel | null>({
    source: this.store.status,
    computation: (status, previous) =>
      previous?.value === 'tracks' && status !== 'ready' ? null : (previous?.value ?? null),
  });
  /** En pantalla completa solo hay vídeo. */
  protected readonly side = computed(() =>
    this.store.fullscreen() ? null : this.workspace.side(),
  );
  private readonly opener = signal<HTMLElement | null>(null);

  protected readonly controlsHidden = computed(
    () =>
      this.store.fullscreen() &&
      this.idle.idle() &&
      !this.store.paused() &&
      !this.panel() &&
      !this.workspace.menu(),
  );

  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor() {
    // Con el vídeo listo, el foco deja «Abrir vídeo»: si no, Espacio volvería a abrir el diálogo.
    effect(() => {
      if (this.store.ready() && !untracked(this.panel)) this.main().nativeElement.focus();
    });
    // Al entrar en pantalla completa empieza a contar la inactividad.
    effect(() => {
      this.store.fullscreen();
      untracked(() => this.idle.wake());
    });
  }

  protected togglePanel(panel: Panel, opener: HTMLElement): void {
    this.opener.set(opener);
    this.panel.update((open) => (open === panel ? null : panel));
  }

  protected onStagePressed(): void {
    if (this.panel()) this.panel.set(null);
    else if (this.vocabulary.card()) this.vocabulary.closeCard();
    else this.store.togglePlay();
  }

  protected openMenu(event: MouseEvent): void {
    event.preventDefault();
    // Si el foco está en la ventana que se cierra, pasa antes a quien la abrió.
    if (document.activeElement?.closest('app-tracks-panel, app-shortcuts-help')) {
      this.opener()?.focus();
    }
    this.panel.set(null);
    this.workspace.menu.set({ x: event.clientX, y: event.clientY });
  }

  /** Tecla de menú o Mayús+F10 fuera del vídeo. El ratón (`button` 2) solo lo abre sobre él. */
  protected onContextMenuKey(event: MouseEvent): void {
    // Un diálogo modal atiende lo suyo.
    if (event.defaultPrevented || event.button >= 0) return;
    if (document.querySelector('dialog[open]')) return;
    const kind = focusKind(document.activeElement);
    if (kind !== 'text' && kind !== 'select') this.openMenu(event);
  }

  /** Si el subtítulo que recibe el foco queda detrás de una ventana flotante, se cierra (WCAG 2.4.11). */
  protected onFocusIn(event: FocusEvent): void {
    this.idle.wake();
    const target = event.target as HTMLElement;
    if (!target.closest('app-subtitle-overlay')) return;
    const box = target.getBoundingClientRect();
    const cover = document
      .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      ?.closest('app-tracks-panel, app-shortcuts-help, app-word-card');
    if (!cover) return;
    if (cover.localName === 'app-word-card') this.vocabulary.closeCard();
    else this.panel.set(null);
  }

  protected openTracks(): void {
    this.opener.set(this.main().nativeElement);
    this.panel.set('tracks');
  }

  protected onKeydown(event: KeyboardEvent): void {
    this.idle.wake();
    // Un diálogo modal o el menú atienden sus propias teclas.
    if (event.defaultPrevented || this.workspace.menu() || document.querySelector('dialog[open]')) {
      return;
    }
    const action = shortcutFor(
      event,
      focusKind(document.activeElement),
      this.store.mac,
      this.subtitles.characterKeys(),
    );
    switch (action) {
      case 'open':
        if (!event.repeat) this.store.openDialog();
        break;
      case 'togglePlay':
        if (!this.store.ready() || event.repeat) return;
        this.store.togglePlay();
        break;
      case 'back':
      case 'forward':
        if (!this.store.ready()) return;
        this.store.seekBy(action === 'back' ? -SEEK_STEP_MS : SEEK_STEP_MS);
        break;
      case 'toggleFullscreen':
        if (event.repeat || !(this.store.ready() || this.store.fullscreen())) return;
        this.store.toggleFullscreen();
        break;
      case 'biggerText':
      case 'smallerText':
        this.subtitles.setSize(this.subtitles.size() + (action === 'biggerText' ? 0.1 : -0.1));
        break;
      case 'save':
        if (!event.repeat) void this.subtitles.save();
        break;
      case 'saveAs':
        if (!event.repeat) void this.subtitles.saveAs();
        break;
      case 'undo':
        this.subtitles.undo();
        break;
      case 'redo':
        this.subtitles.redo();
        break;
      case 'escape':
        if (this.panel()) {
          this.panel.set(null);
          this.opener()?.focus();
        } else if (this.vocabulary.card()) {
          this.vocabulary.closeCard();
          this.main().nativeElement.focus();
        } else if (this.store.fullscreen()) {
          this.store.toggleFullscreen();
        } else {
          return;
        }
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
