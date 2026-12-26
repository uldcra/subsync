import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MpvEngine, type MpvEngineOptions } from '../../electron/engine/mpv-engine';
import type { MpvFrame } from '../../electron/engine/mpv-client';
import { INITIAL_PLAYER_STATE, SPEEDS, type PlayerState } from '../../shared/player';
import { FakeMpvClient, LIBMPV } from './fake-mpv-client';

const TRACKS = [
  { id: 1, type: 'video' },
  { id: 1, type: 'audio', lang: 'eng', selected: true },
  { id: 2, type: 'audio', lang: 'spa' },
  { id: 1, type: 'sub', codec: 'subrip' },
];

let client: FakeMpvClient;
let present: ReturnType<typeof vi.fn<MpvEngineOptions['present']>>;

const createEngine = (changes: Partial<MpvEngineOptions> = {}): MpvEngine =>
  new MpvEngine({ createClient: client.factory, libmpvPath: LIBMPV, present, ...changes });

function startedEngine(): MpvEngine {
  const engine = createEngine();
  engine.start(1280, 720);
  return engine;
}

/** Motor con un vídeo de 60 s abierto y listo. */
async function readyEngine(): Promise<MpvEngine> {
  const engine = startedEngine();
  const opened = engine.open('/videos/a.mkv', 'a.mkv');
  client.change('duration', 60);
  client.load('/videos/a.mkv', TRACKS);
  await opened;
  client.forget();
  return engine;
}

function states(engine: MpvEngine): PlayerState[] {
  const seen: PlayerState[] = [];
  engine.onState((state) => seen.push(state));
  return seen;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  client = new FakeMpvClient();
  present = vi.fn<MpvEngineOptions['present']>();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('arranque', () => {
  it('arranca, mantiene abierto el final y observa las propiedades', () => {
    const engine = createEngine();

    expect(engine.start(1280, 720)).toBeNull();
    expect(engine.getBackend()).toBe('vulkan');
    expect(client.properties).toContainEqual(['keep-open', 'yes']);
    expect(client.observed).toEqual(
      expect.arrayContaining(['time-pos', 'duration', 'pause', 'aid', 'track-list']),
    );
    expect(client.destroyed).toBe(0);
  });

  it('admite cualquier libmpv si no se exige una ruta', () => {
    client.initResult = { ...client.initResult, libmpvPath: '/usr/lib/libmpv.so.2' };
    expect(createEngine({ libmpvPath: null }).start(1280, 720)).toBeNull();
  });

  it.each([
    ['falla initialize', { ok: false, error: 'sin GPU' }, 'sin GPU'],
    ['falla initialize sin motivo', { ok: false }, 'no se pudo iniciar'],
    [
      'se carga otra libmpv',
      { ok: true, sharedTexture: true, libmpvPath: '/usr/lib/libmpv.so.2' },
      '/usr/lib/libmpv.so.2',
    ],
    [
      'no hay textura compartida',
      { ok: true, sharedTexture: false, libmpvPath: LIBMPV, gpuError: 'sin dmabuf' },
      'sin dmabuf',
    ],
  ])('rechaza el motor si %s y lo destruye', (_case, result, reason) => {
    client.initResult = result;
    const engine = createEngine();

    expect(engine.start(1280, 720)).toContain(reason);
    expect(client.destroyed).toBe(1);
    expect(engine.getBackend()).toBe('none');
  });

  it('RF-01: sin motor, abrir explica el fallo y no se queda cargando', async () => {
    client.initResult = { ok: false };
    const engine = startedEngine();

    await engine.open('/videos/a.mkv', 'a.mkv');

    expect(engine.getState().status).toBe('empty');
    expect(engine.getState().error).toEqual({ code: 'engine', fileName: '' });
    expect(client.commands).toEqual([]);
    expect(() => engine.execute({ type: 'play' })).not.toThrow();
  });
});

describe('abrir un vídeo', () => {
  it('RF-01: carga el archivo y queda listo y reproduciendo', async () => {
    const engine = startedEngine();
    const opened = engine.open('/videos/a.mkv', 'a.mkv');

    expect(engine.getState()).toMatchObject({ status: 'loading', fileName: 'a.mkv' });
    expect(client.commands).toContainEqual(['loadfile', '/videos/a.mkv', 'replace']);
    expect(client.properties).toContainEqual(['aid', 'auto']);

    client.change('duration', 60.0004);
    client.load('/videos/a.mkv', TRACKS);
    await opened;

    expect(client.properties).toContainEqual(['pause', false]);
    expect(engine.getState()).toMatchObject({
      status: 'ready',
      durationMs: 60_000,
      audioTrackId: 1,
      error: null,
    });
    expect(engine.getState().audioTracks.map((t) => t.id)).toEqual([1, 2]);
    expect(engine.getState().subtitleTracks).toHaveLength(1);
  });

  it('RF-01: un error del archivo se explica y deja abrir otro', async () => {
    const engine = startedEngine();
    const opened = engine.open('/videos/roto.mkv', 'roto.mkv');

    client.emit({ type: 'end-file', reason: 'error', error: 'formato' });
    await opened;

    expect(engine.getState()).toMatchObject({
      status: 'empty',
      fileName: '',
      error: { code: 'unrecognized', fileName: 'roto.mkv' },
    });
    const next = engine.open('/videos/a.mkv', 'a.mkv');
    client.load('/videos/a.mkv', TRACKS);
    await next;
    expect(engine.getState()).toMatchObject({ status: 'ready', error: null });
  });

  it('RF-01: sustituir un archivo (end-file «stop») no es un error', () => {
    const engine = startedEngine();
    void engine.open('/videos/a.mkv', 'a.mkv');

    client.emit({ type: 'end-file', reason: 'stop' });

    expect(engine.getState()).toMatchObject({ status: 'loading', error: null });
  });

  it('RF-01: un archivo sin vídeo se detiene y se explica', async () => {
    const engine = startedEngine();
    const opened = engine.open('/videos/cancion.mp4', 'cancion.mp4');

    client.load('/videos/cancion.mp4', [{ id: 1, type: 'audio' }]);
    await opened;

    expect(client.commands).toContainEqual(['stop']);
    expect(engine.getState()).toMatchObject({
      status: 'empty',
      audioTracks: [],
      error: { code: 'no-video', fileName: 'cancion.mp4' },
    });
  });

  it('RF-01: si tarda demasiado se explica el fallo', async () => {
    const engine = createEngine({ openTimeoutMs: 500 });
    engine.start(1280, 720);
    const done = vi.fn();
    const opened = engine.open('/videos/a.mkv', 'a.mkv').then(done);

    await vi.advanceTimersByTimeAsync(499);
    expect(engine.getState().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    await opened;

    expect(done).toHaveBeenCalled();
    expect(engine.getState()).toMatchObject({
      status: 'empty',
      error: { code: 'unrecognized', fileName: 'a.mkv' },
    });
  });

  it('RF-01: por defecto espera 20 s', async () => {
    const engine = startedEngine();
    void engine.open('/videos/a.mkv', 'a.mkv');

    await vi.advanceTimersByTimeAsync(19_999);
    expect(engine.getState().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(engine.getState().status).toBe('empty');
  });

  it('RF-01: tras agotar el tiempo se detiene la carga en mpv', async () => {
    const engine = startedEngine();
    void engine.open('/videos/a.mkv', 'a.mkv');

    await vi.advanceTimersByTimeAsync(20_000);

    // Sin «stop», mpv acabaría reproduciendo un vídeo que la app da por fallido.
    expect(client.commands).toContainEqual(['stop']);
  });

  it('RF-01: el tiempo agotado no afecta a un vídeo ya abierto', async () => {
    const engine = await readyEngine();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(engine.getState()).toMatchObject({ status: 'ready', error: null });
  });

  it('RF-01: ignora el file-loaded tardío de un archivo anterior', async () => {
    const engine = startedEngine();
    const first = engine.open('/videos/a.mkv', 'a.mkv');
    const second = engine.open('/videos/b.mkv', 'b.mkv');
    await first;

    client.load('/videos/a.mkv', TRACKS);
    expect(engine.getState()).toMatchObject({ status: 'loading', fileName: 'b.mkv' });

    client.load('/videos/b.mkv', TRACKS);
    await second;
    expect(engine.getState()).toMatchObject({ status: 'ready', fileName: 'b.mkv' });
  });

  it('RF-01: abrir otro vídeo borra los datos del anterior', async () => {
    const engine = await readyEngine();
    client.change('time-pos', 10);

    void engine.open('/videos/b.mkv', 'b.mkv');

    expect(engine.getState()).toMatchObject({
      status: 'loading',
      fileName: 'b.mkv',
      durationMs: 0,
      positionMs: 0,
      audioTracks: [],
      audioTrackId: null,
      subtitleTracks: [],
    });
  });

  it('RF-02: tras un fallo, el vídeo siguiente consta como reproduciendo', async () => {
    const engine = startedEngine();
    // Valor inicial que mpv envía al observar; después solo avisa si cambia.
    client.change('pause', false);
    const broken = engine.open('/videos/roto.mkv', 'roto.mkv');
    client.emit({ type: 'end-file', reason: 'error' });
    await broken;

    const opened = engine.open('/videos/a.mkv', 'a.mkv');
    // mpv ya estaba sin pausa: `pause = false` no genera ningún aviso.
    client.load('/videos/a.mkv', TRACKS);
    await opened;

    expect(engine.getState().paused).toBe(false);
  });

  it('RF-01: permite descartar y mostrar errores', () => {
    const engine = startedEngine();

    engine.reportError({ code: 'no-permission', fileName: 'a.mkv' });
    expect(engine.getState().error).toEqual({ code: 'no-permission', fileName: 'a.mkv' });

    engine.clearError();
    expect(engine.getState().error).toBeNull();
  });
});

describe('órdenes', () => {
  it('RF-02: reproducir y pausar', async () => {
    const engine = await readyEngine();

    engine.execute({ type: 'pause' });
    engine.execute({ type: 'play' });

    expect(client.properties).toEqual([
      ['pause', true],
      ['pause', false],
    ]);
    expect(client.commands).toEqual([]);
  });

  it('RF-02: saltar a una posición', async () => {
    const engine = await readyEngine();

    engine.execute({ type: 'seek', positionMs: 12_345 });

    expect(client.commands).toEqual([['seek', 12.345, 'absolute+exact']]);
    expect(engine.getState().positionMs).toBe(12_345);
  });

  it('RF-02: varios saltos seguidos se suman', async () => {
    const engine = await readyEngine();

    engine.execute({ type: 'seekBy', deltaMs: 5000 });
    engine.execute({ type: 'seekBy', deltaMs: 5000 });
    engine.execute({ type: 'seekBy', deltaMs: 5000 });
    engine.execute({ type: 'seekBy', deltaMs: -5000 });

    expect(client.commands.map((c) => c[1])).toEqual([5, 10, 15, 10]);
    expect(engine.getState().positionMs).toBe(10_000);
  });

  it('RF-02: los saltos se limitan a 0 y a la duración', async () => {
    const engine = await readyEngine();

    engine.execute({ type: 'seekBy', deltaMs: -5000 });
    expect(engine.getState().positionMs).toBe(0);
    engine.execute({ type: 'seek', positionMs: 999_999 });
    expect(engine.getState().positionMs).toBe(60_000);
    engine.execute({ type: 'seekBy', deltaMs: 5000 });

    expect(client.commands.map((c) => c[1])).toEqual([0, 60, 60]);
  });

  it('RF-02: no salta mientras no hay un vídeo listo', () => {
    const engine = startedEngine();
    engine.execute({ type: 'seek', positionMs: 1000 });
    void engine.open('/videos/a.mkv', 'a.mkv');
    client.forget();

    engine.execute({ type: 'seekBy', deltaMs: 1000 });

    expect(client.commands).toEqual([]);
  });

  it('RF-02: reproducir al final vuelve a empezar', async () => {
    const engine = await readyEngine();
    client.change('eof-reached', true);

    engine.execute({ type: 'play' });

    expect(client.commands).toEqual([['seek', 0, 'absolute+exact']]);
    expect(client.properties).toEqual([['pause', false]]);
  });

  it('RF-02: fuera del final, reproducir no salta', async () => {
    const engine = await readyEngine();
    client.change('eof-reached', true);
    client.change('eof-reached', false);

    engine.execute({ type: 'play' });

    expect(client.commands).toEqual([]);
  });

  it('RF-03: volumen y silencio', async () => {
    const engine = await readyEngine();

    engine.execute({ type: 'setVolume', volume: 35 });
    engine.execute({ type: 'setMuted', muted: true });

    expect(client.properties).toEqual([
      ['volume', 35],
      ['mute', true],
    ]);
    client.change('volume', 35.4);
    client.change('mute', true);
    expect(engine.getState()).toMatchObject({ volume: 35, muted: true });
  });

  it.each(SPEEDS)('RF-04: velocidad %s', async (speed) => {
    const engine = await readyEngine();

    engine.execute({ type: 'setSpeed', speed });
    client.change('speed', speed);

    expect(client.properties).toEqual([['speed', speed]]);
    expect(client.commands).toEqual([]);
    expect(engine.getState().speed).toBe(speed);
  });

  it('RF-06: elegir un audio no provoca un salto ni mueve la posición', async () => {
    const engine = await readyEngine();
    engine.execute({ type: 'seek', positionMs: 20_000 });
    client.forget();

    engine.execute({ type: 'selectAudio', trackId: 2 });
    client.change('aid', '2');

    expect(client.properties).toEqual([['aid', 2]]);
    expect(client.commands).toEqual([]);
    expect(engine.getState()).toMatchObject({ audioTrackId: 2, positionMs: 20_000 });
  });

  it('RF-06: elegir un audio inexistente no hace nada', async () => {
    const engine = await readyEngine();
    const seen = states(engine);

    engine.execute({ type: 'selectAudio', trackId: 9 });

    expect(client.properties).toEqual([]);
    expect(client.commands).toEqual([]);
    expect(seen).toEqual([]);
    expect(engine.getState().audioTrackId).toBe(1);
  });
});

describe('avisos de estado', () => {
  it('RF-02: la posición se avisa como mucho cada 100 ms, con el último valor', async () => {
    const engine = await readyEngine();
    const seen = states(engine);

    client.change('time-pos', 1);
    client.change('time-pos', 1.02);
    await vi.advanceTimersByTimeAsync(99);
    client.change('time-pos', 1.04);
    expect(seen).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.map((s) => s.positionMs)).toEqual([1040]);

    for (let i = 1; i <= 30; i++) {
      client.change('time-pos', 1 + i * 0.033);
      await vi.advanceTimersByTimeAsync(33);
    }
    await vi.advanceTimersByTimeAsync(100);
    // Unos 990 ms de reproducción: como mucho diez avisos más.
    expect(seen.length - 1).toBeLessThanOrEqual(10);
    expect(seen.at(-1)?.positionMs).toBe(1990);
  });

  it('RF-02: ignora posiciones no válidas y no baja de cero', async () => {
    const engine = await readyEngine();

    client.change('time-pos', 5);
    client.change('time-pos', NaN);
    client.change('time-pos', undefined);
    expect(engine.getState().positionMs).toBe(5000);

    client.change('time-pos', -0.2);
    expect(engine.getState().positionMs).toBe(0);
  });

  it('RF-06: actualiza las pistas si cambia la lista', async () => {
    const engine = await readyEngine();

    client.change('track-list', [{ id: 3, type: 'audio' }]);
    client.change('aid', 'no');

    expect(engine.getState().audioTracks.map((t) => t.id)).toEqual([3]);
    expect(engine.getState().audioTrackId).toBe(1);
  });

  it('deja de avisar al cancelar la suscripción', () => {
    const engine = startedEngine();
    const listener = vi.fn();
    const unsubscribe = engine.onState(listener);

    client.change('volume', 50);
    unsubscribe();
    client.change('volume', 60);

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('superficie y fotogramas', () => {
  it('cambia el tamaño del motor', () => {
    const engine = startedEngine();
    engine.resize(800, 450);
    expect(client.resizes).toEqual([[800, 450]]);
  });

  it('entrega cada fotograma y devuelve su hueco al liberarlo', () => {
    startedEngine();
    const frame: MpvFrame = {
      kind: 'sharedTexture',
      slotId: 2,
      generation: 7,
      width: 1280,
      height: 720,
      pixelFormat: 'bgra',
      hdr: false,
      timestamp: 0,
    };

    client.frame(frame);
    expect(present).toHaveBeenCalledWith(frame, expect.any(Function));
    expect(client.released).toEqual([]);

    present.mock.calls[0]?.[1]();
    expect(client.released).toEqual([[2, 7]]);
  });

  it('cuenta los fotogramas descartados', () => {
    const engine = startedEngine();
    expect(engine.getDroppedFrames()).toBe(0);
    client.raw.set('frame-drop-count', '4');
    expect(engine.getDroppedFrames()).toBe(4);
  });
});

describe('cierre', () => {
  it('destruye el cliente una vez y deja de avisar', async () => {
    const engine = await readyEngine();
    const seen = states(engine);
    client.change('time-pos', 3);

    engine.dispose();
    engine.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    client.change('volume', 10);

    expect(client.destroyed).toBe(1);
    expect(seen).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resuelve la apertura pendiente y anula su tiempo de espera', async () => {
    const engine = startedEngine();
    const opened = engine.open('/videos/a.mkv', 'a.mkv');

    engine.dispose();

    await expect(opened).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    client.forget();
    engine.execute({ type: 'play' });
    expect(client.properties).toEqual([]);
  });
});
