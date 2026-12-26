import { Component, computed, inject, input, output } from '@angular/core';
import { SPEEDS, type Speed } from '../../shared/player';
import { PlayerStore } from './player-store';
import { SubtitleStore } from './subtitle-store';
import { Workspace } from './workspace';
import { SeekBar } from './seek-bar';
import { VolumeControl } from './volume-control';

@Component({
  selector: 'app-player-controls',
  imports: [SeekBar, VolumeControl],
  templateUrl: './player-controls.html',
  styleUrl: './player-controls.scss',
})
export class PlayerControls {
  readonly tracksOpen = input.required<boolean>();
  readonly tracksRequested = output<HTMLElement>();

  protected readonly store = inject(PlayerStore);
  protected readonly subtitles = inject(SubtitleStore);
  protected readonly workspace = inject(Workspace);
  protected readonly speed = computed(() => this.store.state().speed);
  protected readonly speeds = SPEEDS.map((value) => ({
    value,
    label: `${String(value).replace('.', ',')}×`,
  }));

  protected readonly showPlay = computed(() => !this.store.ready() || this.store.paused());

  protected toggleFullscreen(event: MouseEvent): void {
    // Pulsado con el ratón (`detail` > 0), suelta el foco para que no retenga los controles.
    if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
    this.store.toggleFullscreen();
  }

  protected setSpeed(value: string): void {
    void this.store.send({ type: 'setSpeed', speed: Number(value) as Speed });
  }
}
