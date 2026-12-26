import { Component, inject } from '@angular/core';
import { PlayerStore } from './player-store';

/** Lo que se ve mientras no hay vídeo: inicio o carga. */
@Component({
  selector: 'app-welcome-screen',
  template: `
    <div role="status">
      @if (store.status() === 'loading') {
        <p class="screen">Abriendo «{{ store.state().fileName }}»…</p>
      }
    </div>
    @if (store.status() === 'empty') {
      <div class="screen">
        <p class="lead">Abre un vídeo para empezar</p>
        <button type="button" class="btn btn-primary" (click)="store.openDialog()">
          Abrir vídeo
        </button>
        <p class="hint">También puedes arrastrar un archivo a la ventana.</p>
      </div>
    }
  `,
  styles: `
    // Los clics en el fondo llegan al vídeo, que cierra el panel abierto.
    :host {
      pointer-events: none;
    }

    .screen {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 24px;
      background: var(--stage);
      text-align: center;
      overflow-wrap: anywhere;
    }

    .lead {
      font-size: 18px;
      font-weight: 600;
    }

    .hint {
      color: var(--text-dim);
    }

    button {
      pointer-events: auto;
    }
  `,
})
export class WelcomeScreen {
  protected readonly store = inject(PlayerStore);
}
