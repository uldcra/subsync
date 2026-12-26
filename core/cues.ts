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

/** Frases de la otra pista que acompañan a las de la editada (RF-37). */
export function partnerIds(
  cues: readonly Cue[],
  id: number,
  scope: Scope,
  partner: readonly Cue[],
): ReadonlySet<number> {
  const target = cues.find((cue) => cue.id === id);
  let moved: readonly Cue[] = [];
  if (scope === 'all') {
    moved = partner;
  } else if (target && scope === 'twoPoints') {
    const anchor = firstStart(cues);
    if (target.startMs > anchor) moved = partner.filter((cue) => cue.startMs > anchor);
  } else if (target && partner.length) {
    const pair = makeMatcher(partner)(target);
    if (scope === 'following') {
      const from = (pair ?? target).startMs;
      moved = partner.filter((cue) => cue.startMs >= from);
    } else if (pair) {
      moved = [pair];
    }
  }
  return new Set(moved.map((cue) => cue.id));
}

export interface JointShiftResult extends ShiftResult {
  /** La otra pista, movida lo mismo que la editada. */
  readonly partner: Cue[];
}

/** Desplaza a la vez la pista editada y la otra; con `partner` vacía, solo la editada. */
export function shiftBoth(
  cues: readonly Cue[],
  partner: readonly Cue[],
  id: number,
  scope: Scope,
  deltaMs: number,
): JointShiftResult {
  const moved = movedIds(cues, id, scope);
  const delta = Math.round(deltaMs);
  if (moved.size === 0 || delta === 0 || !Number.isFinite(delta)) {
    return { cues: sortCues(cues), partner: sortCues(partner), clamped: false };
  }
  const movedPartner = partnerIds(cues, id, scope, partner);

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
    // Los grupos se mueven juntos: si una frase llega a 0, ninguna avanza más (D-04).
    const lowest = Math.min(
      firstStart(cues.filter((cue) => moved.has(cue.id))),
      firstStart(partner.filter((cue) => movedPartner.has(cue.id))),
    );
    const applied = Math.max(delta, -lowest);
    clamped = applied !== delta;
    newStart = (startMs) => startMs + applied;
  }

  const apply = (list: readonly Cue[], ids: ReadonlySet<number>): Cue[] =>
    sortCues(list.map((cue) => (ids.has(cue.id) ? moveTo(cue, newStart(cue.startMs)) : cue)));
  return { cues: apply(cues, moved), partner: apply(partner, movedPartner), clamped };
}

export function shiftCues(
  cues: readonly Cue[],
  id: number,
  scope: Scope,
  deltaMs: number,
): ShiftResult {
  const { cues: shifted, clamped } = shiftBoth(cues, [], id, scope, deltaMs);
  return { cues: shifted, clamped };
}

const NTSC_FPS = 24000 / 1001;

/** Cambios de velocidad habituales (RF-36): el factor es fps de origen entre fps de destino. */
export const SPEED_CASES = [
  { label: 'De 25 a 23,976 fps', factor: 25 / NTSC_FPS },
  { label: 'De 23,976 a 25 fps', factor: NTSC_FPS / 25 },
  { label: 'De 25 a 24 fps', factor: 25 / 24 },
  { label: 'De 24 a 25 fps', factor: 24 / 25 },
] as const;

/** Multiplica inicios y finales: las duraciones se estiran o encogen con ellos. */
export function scaleCues(cues: readonly Cue[], factor: number): Cue[] {
  if (!Number.isFinite(factor) || factor <= 0) return sortCues(cues);
  return sortCues(
    cues.map((cue) => {
      const startMs = Math.round(cue.startMs * factor);
      return { ...cue, startMs, endMs: Math.max(startMs + 1, Math.round(cue.endMs * factor)) };
    }),
  );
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

/** La frase de la otra pista que más se solapa con la dada. */
export function makeMatcher(others: readonly Cue[]): (cue: Cue) => Cue | null {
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
    return best;
  };
}

export function makePairing(others: readonly Cue[]): (cue: Cue) => string {
  const match = makeMatcher(others);
  return (cue) => {
    const best = match(cue);
    return best ? plainText(best.text) : '';
  };
}

/** Para recorrer una pista entera es mejor `makePairing`, que prepara la otra una sola vez. */
export const pairedText = (cue: Cue, others: readonly Cue[]): string => makePairing(others)(cue);
