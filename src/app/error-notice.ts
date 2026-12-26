import { Component, computed, ElementRef, inject } from '@angular/core';
import type { PlayerError, PlayerErrorCode } from '../../shared/player';
import { PlayerStore } from './player-store';

const MESSAGES: Record<PlayerErrorCode, (file: string) => string> = {
  'not-found': (file) =>
    `No se encuentra ${file}. Comprueba que no se haya movido o borrado y vuelve a abrirlo.`,
  'no-permission': (file) =>
    `No hay permiso para leer ${file}. Cambia sus permisos o cópialo a otra carpeta.`,
  'not-a-file': (file) =>
    `No se puede abrir ${file} porque no es un archivo. Elige un archivo de vídeo.`,
  unrecognized: (file) =>
    `No se puede reproducir ${file}: está dañado o su formato no se reconoce. Prueba con otro vídeo.`,
  'no-video': (file) => `No se ha encontrado imagen en ${file}. Elige un archivo que tenga vídeo.`,
  engine: (file) =>
    `El motor de vídeo ha fallado al abrir ${file}. Cierra SubSync y vuelve a abrirlo; si sigue igual, reinstálalo.`,
};

export const errorMessage = ({ code, fileName }: PlayerError): string =>
  MESSAGES[code](fileName ? `«${fileName}»` : 'el vídeo');

@Component({
  selector: 'app-error-notice',
  template: `
    @if (message(); as text) {
      <div role="alert">
        <p>{{ text }}</p>
        <button type="button" class="btn" (click)="close()">Cerrar</button>
      </div>
    }
  `,
  // Va encima del vídeo y no sobre él, para no tapar ni ser tapado por las ventanas.
  styles: `
    div {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 10px 16px;
      border-left: 4px solid var(--error);
      background: var(--float);
      overflow-wrap: anywhere;
    }
  `,
})
export class ErrorNotice {
  protected readonly store = inject(PlayerStore);
  protected readonly message = computed(() => {
    const error = this.store.state().error;
    return error ? errorMessage(error) : null;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** El botón desaparece con el aviso: el foco pasa a la zona principal. */
  protected close(): void {
    this.host.closest<HTMLElement>('main')?.focus();
    this.store.dismissError();
  }
}
