// Todos los tiempos internos son milisegundos enteros.

export const secondsToMs = (seconds: number): number => Math.round(seconds * 1000);

export const msToSeconds = (ms: number): number => ms / 1000;

const pad = (value: number): string => String(value).padStart(2, '0');

/** Reloj del reproductor: `mm:ss`, o `h:mm:ss` si `referenceMs` llega a una hora. */
export function formatClock(ms: number, referenceMs: number = ms): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = `${pad(minutes)}:${pad(total % 60)}`;
  return referenceMs >= 3_600_000 ? `${hours}:${rest}` : rest;
}

/** Marca de tiempo de una frase: `mm:ss,mmm`, o `h:mm:ss,mmm` a partir de una hora. */
export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  return `${formatClock(total)},${String(total % 1000).padStart(3, '0')}`;
}

/** Segundos con un decimal y coma, para los avisos de desfase: `0,8`. */
export function formatSeconds(ms: number): string {
  const tenths = Math.round(ms / 100);
  // Sumar 0 evita «-0,0».
  return (tenths / 10 + 0).toFixed(1).replace('.', ',');
}
