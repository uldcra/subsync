// Las palabras consultadas (RF-60 a RF-63).
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NewVocabularyEntry, VocabularyEntry } from '../shared/subtitles';
import { parseVocabularyEntry } from '../shared/validate';
import { JsonStore } from './json-store';

export class Vocabulary {
  private readonly store: JsonStore<readonly VocabularyEntry[]>;

  constructor(directory: string) {
    this.store = new JsonStore<readonly VocabularyEntry[]>(
      join(directory, 'vocabulary.json'),
      (raw) => {
        if (!Array.isArray(raw)) return null;
        const value = raw.flatMap((input) => parseVocabularyEntry(input) ?? []);
        return { value, intact: value.length === raw.length };
      },
      () => [],
    );
  }

  list(): Promise<readonly VocabularyEntry[]> {
    return this.store.read();
  }

  async find(id: string): Promise<VocabularyEntry | null> {
    return (await this.list()).find((entry) => entry.id === id) ?? null;
  }

  add(
    entry: NewVocabularyEntry,
    video: { readonly id: string; readonly fileName: string },
  ): Promise<VocabularyEntry> {
    const word = entry.word.toLocaleLowerCase();
    return this.store.update((entries) => {
      const known = entries.find(
        (other) =>
          other.videoId === video.id &&
          other.phrase === entry.phrase &&
          other.word.toLocaleLowerCase() === word,
      );
      if (known) return [entries, known];
      const added: VocabularyEntry = {
        ...entry,
        id: randomUUID(),
        videoId: video.id,
        videoName: video.fileName,
        createdAt: new Date().toISOString(),
      };
      return [[...entries, added], added];
    });
  }

  remove(ids: readonly string[]): Promise<void> {
    const doomed = new Set(ids);
    return this.store.update((entries) => {
      const kept = entries.filter((entry) => !doomed.has(entry.id));
      return [kept.length === entries.length ? entries : kept, undefined];
    });
  }
}
