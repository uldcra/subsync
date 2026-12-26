// Sabe qué vídeo está abierto: su ruta y su identificador.
import type { PlayerEngine } from '../shared/player';
import type { Storage } from './storage';
import { fingerprintFile, videoIdOf } from './video-id';

export interface CurrentVideo {
  readonly path: string;
  readonly fileName: string;
  /** `null` si no se ha podido identificar. */
  readonly id: string | null;
}

export class VideoTracker {
  private current: Promise<CurrentVideo | null> = Promise.resolve(null);

  constructor(
    private readonly engine: Pick<PlayerEngine, 'open' | 'getState'>,
    private readonly storage: Storage,
  ) {}

  /** El archivo ya está comprobado. */
  async open(path: string, fileName: string): Promise<void> {
    const loaded = this.engine.open(path, fileName);
    // Se asigna antes de esperar: quien pregunte al ver `ready` esperará a la identificación.
    const current: Promise<CurrentVideo | null> = loaded.then(() =>
      this.identify(path, fileName, current),
    );
    this.current = current;
    await current;
  }

  /** Espera a que termine la apertura en curso. */
  async get(): Promise<CurrentVideo | null> {
    let pending: Promise<CurrentVideo | null>;
    let video: CurrentVideo | null;
    do {
      pending = this.current;
      video = await pending;
    } while (pending !== this.current);
    return this.engine.getState().status === 'ready' ? video : null;
  }

  private async identify(
    path: string,
    fileName: string,
    own: Promise<CurrentVideo | null>,
  ): Promise<CurrentVideo | null> {
    const { status, durationMs } = this.engine.getState();
    // Si ha empezado otra apertura, el estado ya no habla de este archivo.
    if (this.current !== own || status !== 'ready') return null;
    let id: string | null = null;
    try {
      const fingerprint = await fingerprintFile(path);
      id = videoIdOf(fingerprint, durationMs);
      await this.storage.setVideo(id, { path, fileName, fingerprint });
    } catch (error) {
      console.error('No se pudo identificar el vídeo:', error);
    }
    return { path, fileName, id };
  }
}
