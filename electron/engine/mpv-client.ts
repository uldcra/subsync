// La parte de `electron-libmpv` que usa el motor. Permite sustituirlo por un doble en las pruebas.
import type Mpv from 'electron-libmpv';

export type MpvFrame = Mpv.MpvFrame;
export type MpvEvent = Mpv.MpvEvent;

export interface MpvClient {
  initialize(options: Mpv.MpvInitOptions): Mpv.MpvInitResult;
  command(...args: (string | number | boolean)[]): number;
  property(name: string, value: string | number | boolean): number;
  observeProperty(name: string, format?: Mpv.MpvObserveFormat): number;
  getRawProperty(name: string, format?: 'string' | 'node'): unknown;
  resize(width: number, height: number): void;
  releaseFrame(slotId: number, generation?: number): void;
  destroy(): void;
}

export interface MpvHandlers {
  onEvent(event: MpvEvent): void;
  onFrame(frame: MpvFrame): void;
}

export type MpvClientFactory = (handlers: MpvHandlers) => MpvClient;
