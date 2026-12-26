import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { formatClock } from '../../core/time';
import { PlayerStore } from './player-store';

// Al arrastrar, como mucho una orden cada tanto, y siempre la última.
const SEEK_INTERVAL_MS = 100;
const SEEK_STEP_MS = 5000;

const ARROWS: Partial<Record<string, number>> = {
  ArrowLeft: -SEEK_STEP_MS,
  ArrowDown: -SEEK_STEP_MS,
  ArrowRight: SEEK_STEP_MS,
  ArrowUp: SEEK_STEP_MS,
};

/** Reloj y barra de posición (RF-02). */
@Component({
  selector: 'app-seek-bar',
  template: `
    <span class="clock">{{ clock() }}</span>
    <input
      #bar
      type="range"
      aria-label="Posición del vídeo"
      min="0"
      step="100"
      [max]="duration()"
      [value]="position()"
      [attr.aria-valuetext]="valueText()"
      [disabled]="!store.ready()"
      (pointerdown)="onPointerDown()"
      (pointerup)="onPointerEnd()"
      (pointercancel)="onPointerEnd()"
      (input)="onInput(bar.valueAsNumber)"
      (change)="onChange()"
      (keydown)="onKeydown($event)"
    />
  `,
  styles: `
    :host {
      display: flex;
      flex: 1 1 240px;
      align-items: center;
      gap: 10px;
    }

    .clock {
      font: 13px var(--mono);
      white-space: nowrap;
    }

    input {
      flex: 1;
      min-width: 100px;
      height: 44px;
      margin: 0;
      accent-color: var(--text);
    }
  `,
})
export class SeekBar {
  protected readonly store = inject(PlayerStore);
  /** Posición que manda el usuario mientras usa la barra; el motor no la mueve. */
  private readonly held = signal<number | null>(null);
  private pointer = false;
  private releasing = false;
  private pending: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSentAt = 0;
  private lastSend = Promise.resolve();

  protected readonly duration = computed(() => this.store.state().durationMs);
  protected readonly position = computed(() => this.held() ?? this.store.state().positionMs);
  protected readonly clock = computed(
    () => `${formatClock(this.position(), this.duration())} / ${formatClock(this.duration())}`,
  );
  protected readonly valueText = computed(
    () => `${formatClock(this.position(), this.duration())} de ${formatClock(this.duration())}`,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
    });
  }

  protected onPointerDown(): void {
    this.pointer = true;
    this.releasing = false;
    this.held.set(this.position());
  }

  protected onPointerEnd(): void {
    this.pointer = false;
    this.release();
  }

  protected onInput(value: number): void {
    this.releasing = false;
    this.held.set(value);
    this.pending = value;
    if (this.timer !== null) return;
    const wait = this.lastSentAt + SEEK_INTERVAL_MS - Date.now();
    if (wait <= 0) this.sendPending();
    else this.timer = setTimeout(() => this.sendPending(), wait);
  }

  protected onChange(): void {
    // Con el puntero, se suelta al levantarlo.
    if (!this.pointer) this.release();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const delta = ARROWS[event.key];
    if (!delta || event.ctrlKey || event.metaKey || event.altKey) return;
    // En la barra, las flechas saltan 5 s y no un paso de 100 ms.
    event.preventDefault();
    this.store.seekBy(delta);
  }

  private sendPending(): void {
    this.timer = null;
    if (this.pending === null) return;
    this.lastSentAt = Date.now();
    this.lastSend = this.store.send({ type: 'seek', positionMs: this.pending });
    this.pending = null;
    if (this.releasing) this.clearWhenSent();
  }

  private release(): void {
    if (this.held() === null) return;
    this.releasing = true;
    if (this.timer === null) this.clearWhenSent();
  }

  /** Se vuelve a seguir al motor cuando ya ha recibido la última orden. */
  private clearWhenSent(): void {
    const sent = this.lastSend;
    void sent.then(() => {
      if (!this.releasing || sent !== this.lastSend) return;
      this.releasing = false;
      this.held.set(null);
    });
  }
}
