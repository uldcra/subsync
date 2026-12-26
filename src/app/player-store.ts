import { computed, DestroyRef, inject, InjectionToken, Service, signal } from '@angular/core';
import type { SubsyncBridge } from '../../shared/bridge';
import {
  INITIAL_PLAYER_STATE,
  type PlayerCommand,
  type PlayerState,
  type PlayerStatus,
} from '../../shared/player';

/** El puente que expone el preload. Las pruebas lo sustituyen. */
export const SUBSYNC_BRIDGE = new InjectionToken<SubsyncBridge>('SUBSYNC_BRIDGE', {
  providedIn: 'root',
  factory: () => (window as Window & { subsync?: SubsyncBridge }).subsync!,
});

/** Estado del reproductor en la interfaz y órdenes hacia el proceso principal. */
@Service()
export class PlayerStore {
  private readonly bridge = inject(SUBSYNC_BRIDGE);
  private readonly playerState = signal(INITIAL_PLAYER_STATE);
  private readonly fullscreenState = signal(false);

  readonly state = this.playerState.asReadonly();
  readonly fullscreen = this.fullscreenState.asReadonly();
  readonly status = computed(() => this.state().status);
  readonly ready = computed(() => this.status() === 'ready');
  readonly paused = computed(() => this.state().paused);
  private readonly loadState = signal<{ readonly status: PlayerStatus }>({ status: 'empty' });
  /** Un objeto nuevo en cada cambio de fase, aunque se vuelva a abrir el mismo vídeo. */
  readonly load = this.loadState.asReadonly();
  /** Se consulta antes de cambiar de vídeo: `false` lo impide. */
  beforeOpen: () => Promise<boolean> = () => Promise.resolve(true);
  readonly mac = this.bridge.platform === 'darwin';

  constructor() {
    let updated = false;
    const stopState = this.bridge.onPlayerState((state) => {
      updated = true;
      this.apply(state);
    });
    const stopFullscreen = this.bridge.onFullscreen((value) => this.fullscreenState.set(value));
    // La respuesta inicial puede llegar después de un aviso más nuevo: entonces no vale.
    void this.run(
      this.bridge.getPlayerState().then((state) => {
        if (!updated) this.apply(state);
      }),
    );
    inject(DestroyRef).onDestroy(() => {
      stopState();
      stopFullscreen();
    });
  }

  send(command: PlayerCommand): Promise<void> {
    return this.run(this.bridge.send(command));
  }

  togglePlay(): void {
    if (this.ready()) void this.send({ type: this.paused() ? 'play' : 'pause' });
  }

  seekBy(deltaMs: number): void {
    if (this.ready()) void this.send({ type: 'seekBy', deltaMs });
  }

  /** Sin vídeo no se entra en pantalla completa, pero siempre se puede salir. */
  toggleFullscreen(): void {
    const fullscreen = this.fullscreen();
    if (fullscreen || this.ready()) void this.run(this.bridge.setFullscreen(!fullscreen));
  }

  openDialog(): void {
    void this.run(this.guarded(() => this.bridge.openVideoDialog()));
  }

  openDroppedFile(file: File): void {
    void this.run(this.guarded(() => this.bridge.openDroppedFile(file)));
  }

  dismissError(): void {
    void this.run(this.bridge.dismissError());
  }

  setVideoSize(width: number, height: number): void {
    void this.run(this.bridge.setVideoSize(width, height));
  }

  private apply(state: PlayerState): void {
    if (state.status !== this.state().status) this.loadState.set({ status: state.status });
    this.playerState.set(state);
  }

  private async guarded(open: () => Promise<void>): Promise<void> {
    if (await this.beforeOpen()) await open();
  }

  private run(task: Promise<unknown>): Promise<void> {
    return task.then(
      () => undefined,
      (error: unknown) => console.error(error),
    );
  }
}
