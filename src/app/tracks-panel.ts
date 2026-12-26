import { afterNextRender, Component, computed, ElementRef, inject, Injector } from '@angular/core';
import { trackLabels } from '../../core/tracks';
import { TRACK_COLORS, type Slot, type SubtitleEncoding } from '../../shared/subtitles';
import { PlayerStore } from './player-store';
import { MAX_SIZE, MIN_SIZE, SubtitleStore, type Track } from './subtitle-store';

const NOTES: Partial<Record<Track['status'], string>> = {
  image: 'Imagen, no editable',
  missing: 'No se encuentra',
  loading: 'Leyendo…',
};

/** Ventana «Pistas»: audio, qué subtítulo va en cada posición, archivos y tamaño. */
@Component({
  selector: 'app-tracks-panel',
  template: `
    <section>
      <h2 id="audio-heading">Audio</h2>
      @if (audioOptions().length) {
        <div class="options" role="group" aria-labelledby="audio-heading">
          @for (track of audioOptions(); track track.id) {
            <button
              type="button"
              class="btn btn-chip"
              [attr.aria-pressed]="track.id === audioId()"
              (click)="selectAudio(track.id)"
            >
              {{ track.label }}
            </button>
          }
        </div>
      } @else {
        <p>Este vídeo no tiene audio.</p>
      }
    </section>

    @for (slot of slots(); track slot.id) {
      <section>
        <h2 [id]="slot.id + '-heading'">{{ slot.title }}</h2>
        <div class="options" role="group" [attr.aria-labelledby]="slot.id + '-heading'">
          @for (track of subtitles.tracks(); track track.key) {
            <button
              type="button"
              class="btn btn-chip"
              [disabled]="track.status === 'image' || track.status === 'missing'"
              [attr.aria-pressed]="track.key === slot.track?.key"
              (click)="subtitles.assign(slot.id, track.key)"
            >
              <span>{{ track.name }}</span>
              @if (note(track); as text) {
                <small>{{ text }}</small>
              }
            </button>
          }
          <button
            type="button"
            class="btn btn-chip"
            [attr.aria-pressed]="!slot.track"
            (click)="subtitles.assign(slot.id, null)"
          >
            Ninguno
          </button>
        </div>
        @if (slot.track; as track) {
          <div class="colors" role="group" [attr.aria-label]="'Color de ' + track.name">
            <span aria-hidden="true">Color</span>
            @for (color of colors; track color.hex) {
              <button
                type="button"
                class="swatch"
                [attr.aria-label]="color.name"
                [title]="color.name"
                [attr.aria-pressed]="color.hex === track.color"
                (click)="subtitles.setColor(track.key, color.hex)"
              >
                <span [style.background]="color.hex"></span>
              </button>
            }
          </div>
        }
      </section>
    }

    <div class="actions">
      <button
        type="button"
        class="btn"
        [disabled]="!subtitles.top() && !subtitles.bottom()"
        (click)="subtitles.swap()"
      >
        Intercambiar arriba y abajo
      </button>
      <button type="button" class="btn import" (click)="subtitles.importFiles()">
        Importar archivo
      </button>
    </div>

    @if (files().length) {
      <section>
        <h2 id="files-heading">Archivos importados</h2>
        <ul aria-labelledby="files-heading">
          @for (file of files(); track file.track.key) {
            <li>
              <span class="file">
                <span [title]="file.track.fileName">{{ file.track.fileName }}</span>
                @if (file.track.status === 'missing') {
                  <small class="warning">No se encuentra el archivo</small>
                } @else if (file.track.uncertain) {
                  <small class="warning">Revisa la codificación: tildes y eñes</small>
                }
              </span>
              @if (file.track.status === 'missing') {
                <button
                  type="button"
                  class="btn"
                  [attr.aria-label]="'Localizar ' + file.track.fileName"
                  (click)="locate(file.track.key)"
                >
                  Localizar…
                </button>
              } @else {
                <select
                  #encoding
                  [class.uncertain]="file.track.uncertain"
                  [attr.aria-label]="'Codificación de ' + file.track.fileName"
                  (change)="setEncoding(file.track.key, file.encoding, encoding)"
                >
                  <option value="utf-8" [selected]="file.encoding === 'utf-8'">UTF-8</option>
                  <option value="windows-1252" [selected]="file.encoding === 'windows-1252'">
                    Windows-1252
                  </option>
                </select>
              }
              <button
                type="button"
                class="btn btn-plain"
                [attr.aria-label]="'Quitar ' + file.track.fileName"
                (click)="remove(file.track.key)"
              >
                Quitar
              </button>
            </li>
          }
        </ul>
      </section>
    }

    <div class="size" role="group" aria-label="Tamaño del texto">
      <span>Tamaño de ambos</span>
      <button
        type="button"
        class="btn btn-icon step"
        aria-label="Reducir el texto"
        [attr.aria-disabled]="subtitles.size() <= minSize"
        (click)="resize(-0.1)"
      >
        −
      </button>
      <output>{{ sizeLabel() }}</output>
      <button
        type="button"
        class="btn btn-icon step"
        aria-label="Aumentar el texto"
        [attr.aria-disabled]="subtitles.size() >= maxSize"
        (click)="resize(0.1)"
      >
        +
      </button>
      <button type="button" class="btn btn-plain" (click)="subtitles.saveDefaultSize()">
        {{ isDefaultSize() ? 'Es el predeterminado' : 'Guardar como predeterminado' }}
      </button>
      <button type="button" class="btn btn-plain" (click)="subtitles.saveDefaultSize(1)">
        Restablecer
      </button>
    </div>
  `,
  styles: `
    :host {
      position: absolute;
      right: 12px;
      bottom: calc(12px + var(--controls-space, 0px));
      z-index: 3;
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 480px;
      max-width: calc(100% - 24px);
      max-height: calc(100% - 24px - var(--controls-space, 0px));
      overflow-y: auto;
      padding: 16px;
    }

    h2 {
      margin-bottom: 6px;
      font-size: 15px;
      font-weight: 600;
    }

    .options,
    .actions,
    .colors,
    .size {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }

    .actions {
      gap: 8px;
    }

    .options .btn {
      display: flex;
      flex-direction: column;
      justify-content: center;
      max-width: 100%;
      overflow: hidden;
      line-height: 1.2;
    }

    small {
      font-size: 12px;
      font-weight: 400;
    }

    .colors {
      gap: 0;
      margin-top: 2px;

      > span {
        margin-right: 6px;
        color: var(--text-dim);
      }
    }

    .swatch {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;

      span {
        width: 22px;
        height: 22px;
        border-radius: 4px;
        outline: 2px solid transparent;
        outline-offset: 3px;
      }

      &[aria-pressed='true'] span {
        outline-color: var(--text);
      }
    }

    @media (forced-colors: active) {
      .swatch span {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }

      .swatch[aria-pressed='true'] span {
        outline-color: CanvasText;
      }
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      padding: 2px 0;
    }

    .file {
      display: flex;
      flex: 1 1 160px;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .warning {
      color: #ffc48a;
    }

    select {
      height: 44px;
      padding: 0 8px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--bar);

      &.uncertain {
        border: 2px solid #ffc48a;
      }
    }

    .size {
      gap: 4px 8px;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }

    .step {
      font-size: 20px;

      &[aria-disabled='true'] {
        opacity: 0.45;
        cursor: default;
      }
    }

    output {
      min-width: 38px;
      font-family: var(--mono);
      text-align: center;
    }
  `,
  host: { class: 'float', role: 'dialog', 'aria-label': 'Pistas', tabindex: '-1' },
})
export class TracksPanel {
  private readonly player = inject(PlayerStore);
  protected readonly subtitles = inject(SubtitleStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly colors = TRACK_COLORS;
  protected readonly minSize = MIN_SIZE;
  protected readonly maxSize = MAX_SIZE;

  private readonly audio = computed(() => this.player.state().audioTracks);
  protected readonly audioId = computed(() => this.player.state().audioTrackId);
  protected readonly audioOptions = computed(() => {
    const labels = trackLabels(this.audio());
    return this.audio().map((track, index) => ({ id: track.id, label: labels[index] }));
  });

  protected readonly slots = computed(
    (): readonly { id: Slot; title: string; track: Track | null }[] => [
      { id: 'top', title: 'Subtítulo de arriba', track: this.subtitles.top() },
      { id: 'bottom', title: 'Subtítulo de abajo', track: this.subtitles.bottom() },
    ],
  );
  /** Las pistas externas. El BOM se conserva al guardar, pero al elegir es UTF-8 sin más. */
  protected readonly files = computed(() =>
    this.subtitles
      .tracks()
      .filter((track) => track.ref.kind === 'external')
      .map((track) => ({
        track,
        encoding: track.encoding === 'utf-8-bom' ? 'utf-8' : track.encoding,
      })),
  );
  protected readonly sizeLabel = computed(
    () => `${String(this.subtitles.size()).replace('.', ',')}×`,
  );
  protected readonly isDefaultSize = computed(
    () => this.subtitles.size() === this.subtitles.defaultSize(),
  );

  constructor() {
    // El foco entra en la pista elegida.
    afterNextRender(() => {
      const element = this.host.nativeElement;
      (
        element.querySelector<HTMLElement>('[aria-pressed="true"], button:not(:disabled)') ??
        element
      ).focus();
    });
  }

  protected note(track: Track): string {
    return NOTES[track.status] ?? '';
  }

  protected selectAudio(trackId: number): void {
    void this.player.send({ type: 'selectAudio', trackId });
  }

  protected resize(step: number): void {
    this.subtitles.setSize(this.subtitles.size() + step);
  }

  protected setEncoding(key: string, current: SubtitleEncoding, select: HTMLSelectElement): void {
    const chosen: SubtitleEncoding = select.value === 'windows-1252' ? 'windows-1252' : 'utf-8';
    // Hasta que se relea se enseña la actual: se puede cancelar por los cambios sin guardar.
    select.value = current;
    void this.subtitles.setEncoding(key, chosen);
  }

  protected async remove(key: string): Promise<void> {
    await this.subtitles.remove(key);
    this.keepFocus();
  }

  protected async locate(key: string): Promise<void> {
    await this.subtitles.locate(key);
    this.keepFocus();
  }

  /** Si el botón pulsado ha desaparecido, el foco no debe salir del panel. */
  private keepFocus(): void {
    afterNextRender(
      () => {
        if (this.host.nativeElement.contains(document.activeElement)) return;
        this.host.nativeElement.querySelector<HTMLElement>('.import')?.focus();
      },
      { injector: this.injector },
    );
  }
}
