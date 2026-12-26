// Doble de `electron-libmpv`: anota lo que pide el motor y deja enviar eventos a mano.
import type {
  MpvClient,
  MpvClientFactory,
  MpvEvent,
  MpvFrame,
  MpvHandlers,
} from '../../electron/engine/mpv-client';

export const LIBMPV = '/opt/subsync/libmpv.so.2';

export class FakeMpvClient implements MpvClient {
  initResult: ReturnType<MpvClient['initialize']> = {
    ok: true,
    backend: 'vulkan',
    sharedTexture: true,
    libmpvPath: LIBMPV,
  };
  readonly commands: (string | number | boolean)[][] = [];
  readonly properties: [string, string | number | boolean][] = [];
  readonly observed: string[] = [];
  readonly resizes: [number, number][] = [];
  readonly released: [number, number | undefined][] = [];
  readonly raw = new Map<string, unknown>();
  destroyed = 0;
  private handlers: MpvHandlers | null = null;

  readonly factory: MpvClientFactory = (handlers) => {
    this.handlers = handlers;
    return this;
  };

  initialize(): ReturnType<MpvClient['initialize']> {
    return this.initResult;
  }

  command(...args: (string | number | boolean)[]): number {
    this.commands.push(args);
    return 0;
  }

  property(name: string, value: string | number | boolean): number {
    this.properties.push([name, value]);
    return 0;
  }

  observeProperty(name: string): number {
    this.observed.push(name);
    return 0;
  }

  getRawProperty(name: string): unknown {
    return this.raw.get(name);
  }

  resize(width: number, height: number): void {
    this.resizes.push([width, height]);
  }

  releaseFrame(slotId: number, generation?: number): void {
    this.released.push([slotId, generation]);
  }

  destroy(): void {
    this.destroyed += 1;
  }

  emit(event: MpvEvent): void {
    this.handlers?.onEvent(event);
  }

  change(name: string, value: unknown): void {
    this.emit({ type: 'property-change', name, value });
  }

  frame(frame: MpvFrame): void {
    this.handlers?.onFrame(frame);
  }

  /** Simula que mpv termina de cargar `path` con esas pistas. */
  load(path: string, tracks: unknown): void {
    this.raw.set('path', path);
    this.raw.set('track-list', tracks);
    this.emit({ type: 'file-loaded' });
  }

  /** Olvida lo anotado para mirar solo lo que venga después. */
  forget(): void {
    this.commands.length = 0;
    this.properties.length = 0;
  }
}
