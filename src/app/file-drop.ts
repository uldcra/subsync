import { Directive, inject, signal } from '@angular/core';
import { PlayerStore } from './player-store';
import { SubtitleStore } from './subtitle-store';

const hasFiles = (event: DragEvent): boolean =>
  !!event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files');

/** Abrir un vídeo arrastrándolo a cualquier punto de la ventana (RF-01). */
@Directive({
  host: {
    '(document:dragenter)': 'onDragOver($event)',
    '(document:dragover)': 'onDragOver($event)',
    '(document:dragleave)': 'onDragLeave($event)',
    '(document:drop)': 'onDrop($event)',
  },
})
export class FileDrop {
  private readonly store = inject(PlayerStore);
  private readonly subtitles = inject(SubtitleStore);
  private readonly active = signal(false);
  readonly dragging = this.active.asReadonly();

  protected onDragOver(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    this.active.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    // Solo al salir de la ventana: al pasar de un elemento a otro hay `relatedTarget`.
    if (!event.relatedTarget) this.active.set(false);
  }

  protected onDrop(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    this.active.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    const srt = files.filter((file) => file.name.toLowerCase().endsWith('.srt'));
    if (srt.length) void this.subtitles.importDropped(srt);
    else if (files[0]) this.store.openDroppedFile(files[0]);
  }
}
