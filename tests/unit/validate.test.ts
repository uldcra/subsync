import { describe, expect, it } from 'vitest';
import { SPEEDS } from '../../shared/player';
import { parseCommand, parseSurfaceSize } from '../../shared/validate';

describe('órdenes válidas', () => {
  it.each([
    { type: 'play' },
    { type: 'pause' },
    { type: 'seek', positionMs: 1000 },
    { type: 'seekBy', deltaMs: -5000 },
    { type: 'setVolume', volume: 40 },
    { type: 'setMuted', muted: true },
    { type: 'selectAudio', trackId: 2 },
  ])('RF-02: acepta $type y devuelve una copia', (input) => {
    const result = parseCommand(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('RF-04: la lista de velocidades es la de la especificación', () => {
    expect([...SPEEDS]).toEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  });

  it.each(SPEEDS)('RF-04: acepta la velocidad %s', (speed) => {
    expect(parseCommand({ type: 'setSpeed', speed })).toEqual({ type: 'setSpeed', speed });
  });

  it('descarta las propiedades extra', () => {
    expect(parseCommand({ type: 'play', positionMs: 3, extra: 'x' })).toEqual({ type: 'play' });
    expect(parseCommand({ type: 'seek', positionMs: 3, path: '/etc' })).toStrictEqual({
      type: 'seek',
      positionMs: 3,
    });
  });
});

describe('límites', () => {
  it('RF-02: redondea los saltos y no deja posiciones negativas', () => {
    expect(parseCommand({ type: 'seek', positionMs: -10 })).toEqual({
      type: 'seek',
      positionMs: 0,
    });
    expect(parseCommand({ type: 'seek', positionMs: 10.6 })).toEqual({
      type: 'seek',
      positionMs: 11,
    });
    expect(parseCommand({ type: 'seekBy', deltaMs: -10.4 })).toEqual({
      type: 'seekBy',
      deltaMs: -10,
    });
  });

  it.each([
    [-1, 0],
    [0, 0],
    [55.5, 56],
    [100, 100],
    [101, 100],
  ])('RF-03: el volumen %s queda en %s', (volume, expected) => {
    expect(parseCommand({ type: 'setVolume', volume })).toEqual({
      type: 'setVolume',
      volume: expected,
    });
  });
});

describe('órdenes inválidas', () => {
  it.each([undefined, null, 'play', 5, true, [], {}, { type: 'quit' }, { type: 1 }])(
    'rechaza %j',
    (input) => {
      expect(parseCommand(input)).toBeNull();
    },
  );

  const notNumbers: unknown[] = [NaN, Infinity, -Infinity, '10', null, undefined, {}];

  it.each(notNumbers)('RF-02: rechaza un salto con %s', (value) => {
    expect(parseCommand({ type: 'seek', positionMs: value })).toBeNull();
    expect(parseCommand({ type: 'seekBy', deltaMs: value })).toBeNull();
  });

  it.each(notNumbers)('RF-03: rechaza el volumen %s', (value) => {
    expect(parseCommand({ type: 'setVolume', volume: value })).toBeNull();
  });

  it.each([0, 0.25, 1.1, 3, -1, NaN, '1', null, undefined])(
    'RF-04: rechaza la velocidad %s',
    (speed) => {
      expect(parseCommand({ type: 'setSpeed', speed })).toBeNull();
    },
  );

  it.each([0, 1, 'true', null, undefined])('RF-03: rechaza silencio %s', (muted) => {
    expect(parseCommand({ type: 'setMuted', muted })).toBeNull();
  });

  it.each([0, -1, 1.5, NaN, Infinity, '1', null, undefined])(
    'RF-06: rechaza la pista de audio %s',
    (trackId) => {
      expect(parseCommand({ type: 'selectAudio', trackId })).toBeNull();
    },
  );
});

describe('tamaño de la superficie de vídeo', () => {
  it('redondea y acota entre 16 y 8192', () => {
    expect(parseSurfaceSize(1280.4, 719.6)).toEqual({ width: 1280, height: 720 });
    expect(parseSurfaceSize(1, 100_000)).toEqual({ width: 16, height: 8192 });
  });

  it.each([NaN, Infinity, 0, 0.5, -20, '800', null, undefined])('rechaza %s', (value) => {
    expect(parseSurfaceSize(value, 600)).toBeNull();
    expect(parseSurfaceSize(800, value)).toBeNull();
  });
});
