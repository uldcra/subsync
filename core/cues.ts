// Operaciones sobre las frases de una pista: desfases, edición y consultas (RF-22 a RF-35).
// Todas devuelven listas nuevas ordenadas por inicio.
import type { Cue } from '../shared/subtitles';
import { plainText } from './words';

export type Scope = 'one' | 'following' | 'all' | 'twoPoints';

export interface ShiftResult {
  readonly cues: Cue[];
  /** No se ha podido mover tanto como se pedía. */
  readonly clamped: boolean;
}

const byStart = (a: Cue, b: Cue): number => a.startMs - b.startMs || a.id - b.id;

const sortCues = (cues: readonly Cue[]): Cue[] => [...cues].sort(byStart);

const firstStart = (cues: readonly Cue[]): number =>
  cues.reduce((min, cue) => Math.min(min, cue.startMs), Infinity);

export function movedIds(cues: readonly Cue[], id: number, scope: Scope): ReadonlySet<number> {
  const target = cues.find((cue) => cue.id === id);
  let moved: readonly Cue[] = [];
  if (scope === 'all') {
    moved = cues;
  } else if (target && scope === 'one') {
    moved = [target];
  } else if (target && scope === 'following') {
    moved = cues.filter((cue) => cue.startMs >= target.startMs);
  } else if (target) {
    // Dos puntos: la primera queda fija, y con ella como segundo punto no hay proporción que aplicar.
    const anchor = firstStart(cues);
    if (target.startMs > anchor) moved = cues.filter((cue) => cue.startMs > anchor);
  }
  return new Set(moved.map((cue) => cue.id));
}

const moveTo = (cue: Cue, startMs: number): Cue => ({
  ...cue,
  startMs,
  endMs: startMs + (cue.endMs - cue.startMs),
});

export function shiftCues(
  cues: readonly Cue[],
  id: number,
  scope: Scope,
  deltaMs: number,
): ShiftResult {
  const moved = movedIds(cues, id, scope);
  const delta = Math.round(deltaMs);
  if (moved.size === 0 || delta === 0 || !Number.isFinite(delta)) {
    return { cues: sortCues(cues), clamped: false };
  }

  let newStart: (startMs: number) => number;
  let clamped: boolean;
  if (scope === 'twoPoints') {
    const anchor = firstStart(cues);
    const span = (cues.find((cue) => cue.id === id)?.startMs ?? anchor) - anchor;
    // Como mínimo 1 ms tras la primera: un factor nulo o negativo invertiría el orden.
    const newSpan = Math.max(1, span + delta);
    clamped = span + delta < 1;
    newStart = (startMs) => anchor + Math.round(((startMs - anchor) * newSpan) / span);
  } else {
    // El grupo se mueve junto: si una llega a 0, ninguna avanza más (D-04).
    const lowest = firstStart(cues.filter((cue) => moved.has(cue.id)));
    const applied = Math.max(delta, -lowest);
    clamped = applied !== delta;
    newStart = (startMs) => startMs + applied;
  }

  return {
    cues: sortCues(
      cues.map((cue) => (moved.has(cue.id) ? moveTo(cue, newStart(cue.startMs)) : cue)),
    ),
    clamped,
  };
}

/** Cambia un solo límite, ajustado para que el inicio no sea negativo y dure al menos 1 ms. */
export function setEdge(
  cues: readonly Cue[],
  id: number,
  edge: 'start' | 'end',
  ms: number,
): Cue[] {
  if (!Number.isFinite(ms)) return sortCues(cues);
  const value = Math.round(ms);
  return sortCues(
    cues.map((cue) => {
      if (cue.id !== id) return cue;
      if (edge === 'end') return { ...cue, endMs: Math.max(value, cue.startMs + 1) };
      const startMs = Math.max(0, Math.min(value, cue.endMs - 1));
      return { ...cue, startMs, endMs: Math.max(cue.endMs, startMs + 1) };
    }),
  );
}

export function setText(cues: readonly Cue[], id: number, text: string): Cue[] {
  const normalized = text.replace(/\r\n?/g, '\n');
  return sortCues(cues.map((cue) => (cue.id === id ? { ...cue, text: normalized } : cue)));
}

export function overlappingIds(cues: readonly Cue[]): ReadonlySet<number> {
  const ids = new Set<number>();
  // La frase anterior que acaba más tarde: basta compararse con ella.
  let longest: Cue | null = null;
  for (const cue of sortCues(cues)) {
    if (longest && cue.startMs < longest.endMs) ids.add(longest.id).add(cue.id);
    if (!longest || cue.endMs > longest.endMs) longest = cue;
  }
  return ids;
}

export function activeCues(cues: readonly Cue[], ms: number): Cue[] {
  return cues.filter((cue) => cue.startMs <= ms && ms < cue.endMs);
}

export function makePairing(others: readonly Cue[]): (cue: Cue) => string {
  const sorted = sortCues(others);
  // Final más tardío hasta cada posición: dice cuándo dejar de buscar hacia atrás.
  const latestEnd: number[] = [];
  for (const other of sorted) latestEnd.push(Math.max(other.endMs, latestEnd.at(-1) ?? 0));

  return (cue) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle].startMs < cue.endMs) low = middle + 1;
      else high = middle;
    }

    let best: Cue | null = null;
    let bestOverlap = 0;
    for (let i = low - 1; i >= 0 && latestEnd[i] > cue.startMs; i--) {
      const other = sorted[i];
      const overlap = Math.min(cue.endMs, other.endMs) - Math.max(cue.startMs, other.startMs);
      // En caso de empate gana la que empieza antes.
      if (overlap > 0 && overlap >= bestOverlap) {
        best = other;
        bestOverlap = overlap;
      }
    }
    return best ? plainText(best.text) : '';
  };
}

/** Para recorrer una pista entera es mejor `makePairing`, que prepara la otra una sola vez. */
export const pairedText = (cue: Cue, others: readonly Cue[]): string => makePairing(others)(cue);
