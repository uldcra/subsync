import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { VIDEO_SURFACE_ID } from '../../shared/bridge';
import { PlayerStore } from './player-store';

/** Superficie del vídeo. El preload pinta en ella y decide su `width` y `height`. */
@Component({
  selector: 'app-video-stage',
  template: `
    <canvas
      #surface
      role="img"
      aria-label="Vídeo"
      [id]="surfaceId"
      [attr.aria-hidden]="!store.ready()"
      [class.playable]="store.ready()"
      (click)="pressed.emit()"
    ></canvas>
  `,
  styles: `
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .playable {
      cursor: var(--stage-cursor, pointer);
    }
  `,
  host: { '(window:resize)': 'reportSize()' },
})
export class VideoStage {
  readonly pressed = output<void>();

  protected readonly store = inject(PlayerStore);
  protected readonly surfaceId = VIDEO_SURFACE_ID;
  private readonly surface = viewChild.required<ElementRef<HTMLCanvasElement>>('surface');
  private lastSize = '';

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.reportSize());
      observer.observe(this.surface().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
      this.reportSize();
    });
  }

  /** Avisa del tamaño en píxeles físicos. El evento `resize` cubre el cambio de pantalla. */
  protected reportSize(): void {
    const canvas = this.surface().nativeElement;
    const width = Math.round(canvas.clientWidth * window.devicePixelRatio);
    const height = Math.round(canvas.clientHeight * window.devicePixelRatio);
    const size = `${width}x${height}`;
    if (!width || !height || size === this.lastSize) return;
    this.lastSize = size;
    this.store.setVideoSize(width, height);
  }
}
