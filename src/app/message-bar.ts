import { Component, effect, inject } from '@angular/core';
import { SubtitleStore, type Message } from './subtitle-store';

const INFO_MS = 5000;

/** Avisos de importar y guardar. Los informativos se van solos. */
@Component({
  selector: 'app-message-bar',
  // Las dos zonas existen siempre: así el lector de pantalla anuncia lo que entra.
  template: `
    <div role="status">
      @if (store.message(); as message) {
        @if (message.kind === 'info') {
          <div class="bar">
            <p>{{ message.text }}</p>
            @if (message.action; as action) {
              <button type="button" class="btn" (click)="run(message)">{{ action.label }}</button>
            }
            <button type="button" class="btn" (click)="store.message.set(null)">Cerrar</button>
          </div>
        }
      }
    </div>
    <div role="alert">
      @if (store.message(); as message) {
        @if (message.kind === 'error') {
          <div class="bar error">
            <p>{{ message.text }}</p>
            @if (message.action; as action) {
              <button type="button" class="btn" (click)="run(message)">{{ action.label }}</button>
            }
            <button type="button" class="btn" (click)="store.message.set(null)">Cerrar</button>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 10px 16px;
      border-left: 4px solid var(--focus);
      background: var(--float);
      overflow-wrap: anywhere;
    }

    .error {
      border-left-color: var(--error);
    }
  `,
})
export class MessageBar {
  protected readonly store = inject(SubtitleStore);

  constructor() {
    effect((onCleanup) => {
      const message = this.store.message();
      // Con una acción pendiente no desaparece.
      if (message?.kind !== 'info' || message.action) return;
      const timer = setTimeout(() => this.store.message.set(null), INFO_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected run(message: Message): void {
    this.store.message.set(null);
    message.action?.run();
  }
}
