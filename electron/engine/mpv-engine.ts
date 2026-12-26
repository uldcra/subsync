import {
  INITIAL_PLAYER_STATE,
  type PlayerCommand,
  type PlayerEngine,
  type PlayerError,
  type PlayerErrorCode,
  type PlayerState,
} from '../../shared/player';
import { msToSeconds, secondsToMs } from '../../core/time';
import { parseTrackList } from '../../core/tracks';
import type { MpvClient, MpvClientFactory, MpvEvent, MpvFrame } from './mpv-client';

export interface MpvEngineOptions {
  createClient: MpvClientFactory;
  /** Biblioteca que debe cargarse. Si el motor carga otra, se rechaza. */
  libmpvPath: string | null;
  /** Recibe cada fotograma. `release` devuelve el hueco al motor. */
  present(frame: MpvFrame, release: () => void): void;
  adapter?: { vendorId: number; deviceId: number };
  openTimeoutMs?: number;
}

interface PendingOpen {
  readonly path: string;
  readonly fileName: string;
  readonly done: () => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

// La posición cambia en cada fotograma: basta con avisar diez veces por segundo.
const POSITION_INTERVAL_MS = 100;

export class MpvEngine implements PlayerEngine {
  private state: PlayerState = INITIAL_PLAYER_STATE;
  private readonly listeners = new Set<(state: PlayerState) => void>();
  private client: MpvClient | null = null;
  private pending: PendingOpen | null = null;
  private positionTimer: ReturnType<typeof setTimeout> | null = null;
  private ended = false;
  private backend = 'none';
  private initError: string | null = null;

  constructor(private readonly options: MpvEngineOptions) {}

  /** Arranca libmpv. Devuelve el motivo si no se puede. */
  start(width: number, height: number): string | null {
    const client = this.options.createClient({
      onEvent: (event) => this.handleEvent(event),
      onFrame: (frame) => this.handleFrame(frame),
    });
    const result = client.initialize({
      width,
      height,
      preferGpu: true,
      preferredAdapterVendorId: this.options.adapter?.vendorId,
      preferredAdapterDeviceId: this.options.adapter?.deviceId,
    });

    let failure: string | null = null;
    if (!result.ok) {
      failure = result.error ?? 'libmpv no se pudo iniciar';
    } else if (this.options.libmpvPath && result.libmpvPath !== this.options.libmpvPath) {
      // El paquete recurre a la libmpv del sistema si falla la nuestra: no se admite.
      failure = `Se cargó otra libmpv: ${result.libmpvPath}`;
    } else if (!result.sharedTexture) {
      failure = `No hay textura compartida: ${result.gpuError ?? result.backend}`;
    }

    if (failure) {
      client.destroy();
      this.initError = failure;
      return failure;
    }

    this.client = client;
    this.backend = result.backend ?? 'desconocido';
    client.property('keep-open', 'yes');
    for (const name of ['time-pos', 'duration', 'speed', 'volume']) {
      client.observeProperty(name, 'double');
    }
    for (const name of ['pause', 'mute', 'eof-reached']) client.observeProperty(name, 'flag');
    client.observeProperty('aid', 'string');
    client.observeProperty('track-list', 'node');
    return null;
  }

  getBackend(): string {
    return this.backend;
  }

  getDroppedFrames(): number {
    const value = Number(this.client?.getRawProperty('frame-drop-count'));
    return Number.isFinite(value) ? value : 0;
  }

  getState(): PlayerState {
    return this.state;
  }

  onState(listener: (state: PlayerState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reportError(error: PlayerError): void {
    this.update({ error });
  }

  clearError(): void {
    this.update({ error: null });
  }

  open(path: string, fileName: string): Promise<void> {
    const client = this.client;
    if (!client) {
      this.update({ error: { code: 'engine', fileName: '' } });
      console.error('Motor no disponible:', this.initError);
      return Promise.resolve();
    }
    this.finishPending();
    this.ended = false;
    this.update({
      status: 'loading',
      fileName,
      durationMs: 0,
      positionMs: 0,
      audioTracks: [],
      audioTrackId: null,
      subtitleTracks: [],
      error: null,
    });
    return new Promise((done) => {
      const timer = setTimeout(() => {
        // Si no se detiene, el archivo podría empezar a sonar después de haber dado el error.
        client.command('stop');
        this.fail('unrecognized');
      }, this.options.openTimeoutMs ?? 20_000);
      this.pending = { path, fileName, done, timer };
      // La pista elegida en el vídeo anterior no vale para este.
      client.property('aid', 'auto');
      client.command('loadfile', path, 'replace');
    });
  }

  execute(command: PlayerCommand): void {
    const client = this.client;
    if (!client) return;
    switch (command.type) {
      case 'play':
        // Al final del vídeo, reproducir vuelve a empezar.
        if (this.ended) client.command('seek', 0, 'absolute+exact');
        client.property('pause', false);
        break;
      case 'pause':
        client.property('pause', true);
        break;
      case 'seek':
        if (this.state.status !== 'ready') return;
        this.seekTo(client, command.positionMs);
        break;
      case 'seekBy':
        if (this.state.status !== 'ready') return;
        this.seekTo(client, this.state.positionMs + command.deltaMs);
        break;
      case 'setSpeed':
        client.property('speed', command.speed);
        break;
      case 'setVolume':
        client.property('volume', command.volume);
        break;
      case 'setMuted':
        client.property('mute', command.muted);
        break;
      case 'selectAudio':
        if (this.state.audioTracks.some((track) => track.id === command.trackId)) {
          client.property('aid', command.trackId);
        }
        break;
    }
  }

  resize(width: number, height: number): void {
    this.client?.resize(width, height);
  }

  dispose(): void {
    this.finishPending();
    if (this.positionTimer) clearTimeout(this.positionTimer);
    this.positionTimer = null;
    this.listeners.clear();
    this.client?.destroy();
    this.client = null;
  }

  private seekTo(client: MpvClient, positionMs: number): void {
    // Hay archivos que no declaran su duración: en ese caso no hay límite superior.
    const limit = this.state.durationMs > 0 ? this.state.durationMs : Infinity;
    const target = Math.min(limit, Math.max(0, positionMs));
    client.command('seek', msToSeconds(target), 'absolute+exact');
    // Se adelanta la posición para que varios saltos seguidos se sumen.
    this.update({ positionMs: target });
  }

  private handleFrame(frame: MpvFrame): void {
    this.options.present(frame, () => this.client?.releaseFrame(frame.slotId, frame.generation));
  }

  private handleEvent(event: MpvEvent): void {
    switch (event.type) {
      case 'property-change':
        this.handleProperty(event.name ?? '', event.value);
        break;
      case 'file-loaded':
        this.handleLoaded();
        break;
      case 'end-file':
        if (event.reason === 'error') {
          console.error('mpv:', event.error);
          this.fail('unrecognized');
        }
        break;
      case 'log-message':
        if (event.level === 'error' || event.level === 'fatal') {
          console.error(`mpv [${event.prefix}] ${event.text?.trim()}`);
        }
        break;
    }
  }

  private handleLoaded(): void {
    const client = this.client;
    const pending = this.pending;
    if (!client || !pending) return;
    // Puede llegar tarde el aviso de un archivo anterior.
    if (client.getRawProperty('path') !== pending.path) return;
    const tracks = parseTrackList(client.getRawProperty('track-list', 'node'));
    if (!tracks.hasVideo) {
      client.command('stop');
      this.fail('no-video');
      return;
    }
    client.property('pause', false);
    // El aviso de la duración puede llegar después, y hace falta ya para identificar el vídeo.
    const duration = Number(client.getRawProperty('duration'));
    this.update({
      status: 'ready',
      durationMs: duration > 0 ? secondsToMs(duration) : this.state.durationMs,
      // mpv solo avisa si el valor cambia, y puede que ya estuviera sin pausa.
      paused: false,
      audioTracks: tracks.audio,
      audioTrackId: tracks.selectedAudioId,
      subtitleTracks: tracks.subtitles,
    });
    this.finishPending();
  }

  private handleProperty(name: string, value: unknown): void {
    const number = typeof value === 'number' && Number.isFinite(value) ? value : null;
    switch (name) {
      case 'time-pos':
        if (number !== null && this.state.status === 'ready') {
          this.updatePosition(Math.max(0, secondsToMs(number)));
        }
        break;
      case 'duration':
        // Puede llegar tarde la de un archivo que ya se ha rechazado.
        if (number !== null && this.state.status !== 'empty')
          this.update({ durationMs: secondsToMs(number) });
        break;
      case 'speed':
        if (number !== null) this.update({ speed: number });
        break;
      case 'volume':
        if (number !== null) this.update({ volume: Math.round(number) });
        break;
      case 'mute':
        this.update({ muted: value === true });
        break;
      case 'pause':
        this.update({ paused: value === true });
        break;
      case 'eof-reached':
        this.ended = value === true;
        break;
      case 'aid': {
        const id = Number(value);
        if (Number.isInteger(id) && id > 0) this.update({ audioTrackId: id });
        break;
      }
      case 'track-list': {
        if (this.state.status !== 'ready') break;
        const tracks = parseTrackList(value);
        this.update({ audioTracks: tracks.audio, subtitleTracks: tracks.subtitles });
        break;
      }
    }
  }

  private fail(code: PlayerErrorCode): void {
    const fileName = this.pending?.fileName ?? this.state.fileName;
    this.update({
      status: 'empty',
      fileName: '',
      durationMs: 0,
      positionMs: 0,
      paused: true,
      audioTracks: [],
      audioTrackId: null,
      subtitleTracks: [],
      error: { code, fileName },
    });
    this.finishPending();
  }

  private finishPending(): void {
    if (!this.pending) return;
    clearTimeout(this.pending.timer);
    this.pending.done();
    this.pending = null;
  }

  private updatePosition(positionMs: number): void {
    this.state = { ...this.state, positionMs };
    if (this.positionTimer) return;
    this.positionTimer = setTimeout(() => {
      this.positionTimer = null;
      this.emit();
    }, POSITION_INTERVAL_MS);
  }

  private update(changes: Partial<PlayerState>): void {
    this.state = { ...this.state, ...changes };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }
}
