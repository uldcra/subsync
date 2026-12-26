import { Service, signal } from '@angular/core';

export type Side = 'editor' | 'vocabulary';

/** Qué zonas de la ventana están abiertas. */
@Service()
export class Workspace {
  /** Panel lateral. */
  readonly side = signal<Side | null>(null);
  /** Menú contextual, en coordenadas de la ventana. */
  readonly menu = signal<{ readonly x: number; readonly y: number } | null>(null);

  toggleSide(side: Side): void {
    this.side.update((open) => (open === side ? null : side));
  }
}
