import { TestBed } from '@angular/core/testing';
import { INITIAL_PLAYER_STATE, type PlayerState } from '../../shared/player';
import { FakeBridge, READY_STATE } from './fake-bridge';
import { PlayerStore, SUBSYNC_BRIDGE } from './player-store';

describe('PlayerStore', () => {
  let bridge: FakeBridge;

  const createStore = () => {
    TestBed.configureTestingModule({ providers: [{ provide: SUBSYNC_BRIDGE, useValue: bridge }] });
    return TestBed.inject(PlayerStore);
  };

  beforeEach(() => (bridge = new FakeBridge()));
  afterEach(() => vi.restoreAllMocks());

  it('RF-01 toma el estado inicial y sigue los avisos del motor', async () => {
    bridge.initialState = Promise.resolve(READY_STATE);
    const store = createStore();
    await bridge.initialState;
    expect(store.state()).toEqual(READY_STATE);

    bridge.emitState({ positionMs: 20_000 });
    bridge.emitFullscreen(true);
    expect(store.state().positionMs).toBe(20_000);
    expect(store.fullscreen()).toBe(true);
  });

  it('RF-01 la respuesta inicial tardía no pisa un estado más nuevo', async () => {
    let answer: (state: PlayerState) => void = () => undefined;
    bridge.initialState = new Promise((resolve) => (answer = resolve));
    const store = createStore();
    bridge.emitState({});
    answer(INITIAL_PLAYER_STATE);
    await bridge.initialState;
    expect(store.status()).toBe('ready');
  });

  it('RF-02 reproduce o pausa según el estado, solo con vídeo', () => {
    const store = createStore();
    store.togglePlay();
    store.seekBy(5000);
    expect(bridge.commands).toEqual([]);

    bridge.emitState({ paused: false });
    store.togglePlay();
    bridge.emitState({ paused: true });
    store.togglePlay();
    expect(bridge.commands).toEqual([{ type: 'pause' }, { type: 'play' }]);
  });

  it('RF-05 no entra en pantalla completa sin vídeo, pero siempre puede salir', () => {
    const store = createStore();
    store.toggleFullscreen();
    bridge.emitFullscreen(true);
    store.toggleFullscreen();
    expect(bridge.fullscreenRequests).toEqual([false]);
  });

  it('RF-01 recoge los rechazos del puente', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('Orden no válida');
    bridge.send = () => Promise.reject(failure);
    await createStore().send({ type: 'play' });
    expect(log).toHaveBeenCalledWith(failure);
  });

  it('cancela las suscripciones al destruirse', () => {
    createStore();
    TestBed.resetTestingModule();
    expect(bridge.stateListeners.size).toBe(0);
    expect(bridge.fullscreenListeners.size).toBe(0);
  });
});
