import { describe, expect, it } from 'vitest';
import { formatClock, msToSeconds, secondsToMs } from '../../core/time';

describe('conversión de tiempos', () => {
  it('redondea los segundos a milisegundos enteros', () => {
    expect(secondsToMs(1.2344)).toBe(1234);
    expect(secondsToMs(1.2346)).toBe(1235);
    expect(secondsToMs(0.1 + 0.2)).toBe(300);
    expect(secondsToMs(0)).toBe(0);
  });

  it('convierte milisegundos a segundos', () => {
    expect(msToSeconds(1500)).toBe(1.5);
  });
});

describe('reloj del reproductor', () => {
  it('RF-02: sin horas muestra mm:ss y trunca los milisegundos', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(65_999)).toBe('01:05');
    expect(formatClock(3_599_999)).toBe('59:59');
  });

  it('RF-02: a partir de una hora muestra h:mm:ss', () => {
    expect(formatClock(3_600_000)).toBe('1:00:00');
    expect(formatClock(36_061_000)).toBe('10:01:01');
  });

  it('RF-02: la referencia decide el formato de la posición', () => {
    expect(formatClock(5_000, 3_600_000)).toBe('0:00:05');
    expect(formatClock(5_000, 3_599_999)).toBe('00:05');
  });

  it('RF-02: un tiempo negativo se muestra como cero', () => {
    expect(formatClock(-1_000)).toBe('00:00');
  });
});
