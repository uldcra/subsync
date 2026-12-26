import { Component, computed, inject } from '@angular/core';
import { PlayerStore } from './player-store';

const SPEAKER = 'M2 6.5h3L9 3v12l-4-3.5H2z';

/** Silencio y volumen (RF-03). Funcionan también sin vídeo. */
@Component({
  selector: 'app-volume-control',
  template: `
    <button
      type="button"
      class="btn btn-icon"
      aria-label="Silenciar"
      title="Silenciar"
      [attr.aria-pressed]="muted()"
      (click)="toggleMuted()"
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 18 18"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
      >
        <path [attr.d]="icon()" />
      </svg>
    </button>
    <input
      #slider
      type="range"
      aria-label="Volumen"
      min="0"
      max="100"
      [value]="volume()"
      [attr.aria-valuetext]="volume() + ' %'"
      (input)="setVolume(slider.valueAsNumber)"
    />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    input {
      width: 80px;
      height: 44px;
      margin: 0;
      accent-color: var(--text);
    }
  `,
})
export class VolumeControl {
  private readonly store = inject(PlayerStore);
  protected readonly muted = computed(() => this.store.state().muted);
  protected readonly volume = computed(() => this.store.state().volume);
  protected readonly icon = computed(() =>
    this.muted()
      ? `${SPEAKER}M12 7l4 4M16 7l-4 4`
      : `${SPEAKER}M12 6.5a3.5 3.5 0 0 1 0 5M14 4a7 7 0 0 1 0 10`,
  );

  protected toggleMuted(): void {
    void this.store.send({ type: 'setMuted', muted: !this.muted() });
  }

  protected setVolume(volume: number): void {
    if (this.muted()) void this.store.send({ type: 'setMuted', muted: false });
    void this.store.send({ type: 'setVolume', volume });
  }
}
