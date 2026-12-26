// Un archivo JSON de datos propios: se escribe entero, en orden y sin perder lo ilegible.
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { track, writeFileAtomic } from './atomic-write';
import { isMissing } from './file-errors';

/** `intact` es falso si ha habido que descartar algo al leer. */
export type Parsed<T> = { readonly value: T; readonly intact: boolean } | null;

export class JsonStore<T> {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly path: string,
    private readonly parse: (raw: unknown) => Parsed<T>,
    private readonly empty: () => T,
  ) {}

  read(): Promise<T> {
    return this.serial(() => this.load());
  }

  /** Lee, cambia y guarda sin que otra operación se cuele en medio. */
  update<R>(change: (value: T) => readonly [T, R]): Promise<R> {
    return this.serial(async () => {
      const value = await this.load();
      const [next, result] = change(value);
      if (next !== value) await this.save(next);
      return result;
    });
  }

  write(value: T): Promise<void> {
    return this.serial(() => this.save(value));
  }

  remove(): Promise<void> {
    return this.serial(() => rm(this.path, { force: true }));
  }

  private serial<R>(work: () => Promise<R>): Promise<R> {
    const next = this.tail.then(work);
    this.tail = next.catch(() => undefined);
    return track(next);
  }

  private async load(): Promise<T> {
    let text: string;
    try {
      text = await readFile(this.path, 'utf8');
    } catch (error) {
      // Si no se puede leer, mejor fallar que sobrescribirlo con datos vacíos.
      if (isMissing(error)) return this.empty();
      throw error;
    }
    let parsed: Parsed<T> = null;
    try {
      parsed = this.parse(JSON.parse(text));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (parsed?.intact) return parsed.value;

    const aside = `${this.path}.corrupt-${Date.now()}-${randomUUID().slice(0, 8)}`;
    console.error(`Datos dañados en ${this.path}; se apartan en ${aside}`);
    if (!parsed) {
      await rename(this.path, aside);
      return this.empty();
    }
    await copyFile(this.path, aside);
    await this.save(parsed.value);
    return parsed.value;
  }

  private async save(value: T): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await writeFileAtomic(this.path, JSON.stringify(value), 0o600);
  }
}
