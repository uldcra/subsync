import { ComponentFixture, TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import type { PlayerErrorCode } from '../../shared/player';
import { App } from './app';
import { FakeBridge, FakeResizeObserver } from './fake-bridge';
import { SUBSYNC_BRIDGE } from './player-store';

describe('App', () => {
  let bridge: FakeBridge;
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;

  const settle = () => fixture.whenStable();

  const create = async () => {
    TestBed.configureTestingModule({ providers: [{ provide: SUBSYNC_BRIDGE, useValue: bridge }] });
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement as HTMLElement;
    await settle();
  };

  const ready = async (changes: Parameters<FakeBridge['emitState']>[0] = {}) => {
    bridge.emitState(changes);
    await settle();
  };

  const query = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;

  const button = (name: string, scope: ParentNode = root) =>
    Array.from(scope.querySelectorAll('button')).find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === name,
    )!;

  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(event);
    await settle();
    return event;
  };

  const drag = async (type: string, types: string[], files: File[] = []) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { types, files } });
    root.dispatchEvent(event);
    await settle();
    return event;
  };

  const input = (name: string) => query<HTMLInputElement>(`input[aria-label="${name}"]`);

  const move = (element: HTMLInputElement, value: number) => {
    element.value = String(value);
    element.dispatchEvent(new Event('input'));
  };

  beforeEach(() => {
    bridge = new FakeBridge();
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('sin vídeo', () => {
    beforeEach(create);

    it('RF-01 ofrece abrir un vídeo y desactiva los controles', () => {
      expect(query('h1').textContent).toBe('SubSync');
      button('Abrir vídeo', query('app-welcome-screen')).click();
      button('Abrir vídeo', query('header')).click();
      expect(bridge.dialogs).toBe(2);
      for (const name of [
        'Reproducir',
        '−5 s Retroceder 5 segundos',
        'Pistas',
        'Pantalla completa',
      ]) {
        expect(button(name).disabled, name).toBe(true);
      }
      expect(input('Posición del vídeo').disabled).toBe(true);
      expect(query<HTMLSelectElement>('select').disabled).toBe(true);
      expect(input('Volumen').disabled).toBe(false);
      expect(button('Silenciar').disabled).toBe(false);
    });

    it('RF-01 anuncia la carga', async () => {
      await ready({ status: 'loading', fileName: 'largo.mkv' });
      expect(query('[role="status"]').textContent).toContain('Abriendo «largo.mkv»');
    });

    it('RF-07 tiene siempre el canvas del vídeo, sin fijar su width ni height', async () => {
      const canvas = query('canvas#video-surface');
      await ready();
      expect(query('canvas#video-surface')).toBe(canvas);
      expect(canvas.hasAttribute('width')).toBe(false);
      expect(canvas.hasAttribute('height')).toBe(false);
    });

    it('RF-07 comunica el tamaño del vídeo en píxeles físicos', () => {
      const canvas = query('canvas');
      vi.spyOn(canvas, 'clientWidth', 'get').mockReturnValue(640);
      vi.spyOn(canvas, 'clientHeight', 'get').mockReturnValue(360);
      vi.stubGlobal('devicePixelRatio', 1.5);
      FakeResizeObserver.callbacks.forEach((callback) => callback());
      FakeResizeObserver.callbacks.forEach((callback) => callback());
      expect(bridge.sizes).toEqual([[960, 540]]);
    });
  });

  describe('controles', () => {
    beforeEach(async () => {
      await create();
      await ready();
    });

    it('RF-02 muestra nombre y reloj, y manda reproducir, pausar y saltar', async () => {
      expect(query('h1').textContent).toBe('el-faro.mkv');
      expect(query('.clock').textContent).toBe('00:14 / 00:48');
      expect(input('Posición del vídeo').getAttribute('aria-valuetext')).toBe('00:14 de 00:48');
      button('Pausar').click();
      button('−5 s Retroceder 5 segundos').click();
      button('+5 s Avanzar 5 segundos').click();
      await ready({ paused: true });
      button('Reproducir').click();
      expect(bridge.commands).toEqual([
        { type: 'pause' },
        { type: 'seekBy', deltaMs: -5000 },
        { type: 'seekBy', deltaMs: 5000 },
        { type: 'play' },
      ]);
    });

    it('RF-02 pulsar el vídeo reproduce o pausa', () => {
      query('canvas').click();
      expect(bridge.commands).toEqual([{ type: 'pause' }]);
    });

    it('RF-02 al arrastrar la barra no retrocede y busca como mucho cada 100 ms', async () => {
      vi.useFakeTimers();
      const bar = input('Posición del vídeo');
      bar.dispatchEvent(new Event('pointerdown'));
      move(bar, 20_000);
      move(bar, 21_000);
      move(bar, 22_000);
      bridge.emitState({ positionMs: 14_100 });
      TestBed.tick();
      expect(bar.value).toBe('22000');
      expect(bridge.commands).toEqual([{ type: 'seek', positionMs: 20_000 }]);

      bar.dispatchEvent(new Event('pointerup'));
      bar.dispatchEvent(new Event('change'));
      await vi.advanceTimersByTimeAsync(100);
      expect(bridge.commands).toEqual([
        { type: 'seek', positionMs: 20_000 },
        { type: 'seek', positionMs: 22_000 },
      ]);

      bridge.emitState({ positionMs: 22_500 });
      TestBed.tick();
      expect(bar.value).toBe('22500');
    });

    it('RF-02 en la barra, las flechas saltan 5 s una sola vez', async () => {
      input('Posición del vídeo').focus();
      const event = await press('ArrowRight');
      expect(event.defaultPrevented).toBe(true);
      expect(bridge.commands).toEqual([{ type: 'seekBy', deltaMs: 5000 }]);
    });

    it('RF-03 ajusta el volumen, silencia y al moverlo quita el silencio', async () => {
      button('Silenciar').click();
      await ready({ muted: true });
      expect(button('Silenciar').getAttribute('aria-pressed')).toBe('true');
      move(input('Volumen'), 40);
      expect(bridge.commands).toEqual([
        { type: 'setMuted', muted: true },
        { type: 'setMuted', muted: false },
        { type: 'setVolume', volume: 40 },
      ]);
    });

    it('RF-04 ofrece las siete velocidades con coma decimal', async () => {
      const select = query<HTMLSelectElement>('select');
      expect(Array.from(select.options, (option) => option.textContent?.trim())).toEqual([
        '0,5×',
        '0,75×',
        '1×',
        '1,25×',
        '1,5×',
        '1,75×',
        '2×',
      ]);
      expect(select.value).toBe('1');
      select.value = '1.25';
      select.dispatchEvent(new Event('change'));
      expect(bridge.commands).toEqual([{ type: 'setSpeed', speed: 1.25 }]);
      await ready({ speed: 2 });
      expect(select.value).toBe('2');
    });

    it('RF-05 el botón entra y sale de pantalla completa y oculta la cabecera', async () => {
      button('Pantalla completa').click();
      bridge.emitFullscreen(true);
      await settle();
      expect(query('app-header').hidden).toBe(true);
      button('Salir de pantalla completa').click();
      expect(bridge.fullscreenRequests).toEqual([true, false]);
    });

    it('RF-05 oculta los controles tras 3 s y los recupera con ratón, teclado o foco', () => {
      vi.useFakeTimers();
      const idle = () => {
        TestBed.tick();
        return root.classList.contains('idle');
      };
      bridge.emitFullscreen(true);
      TestBed.tick();
      vi.advanceTimersByTime(2900);
      expect(idle()).toBe(false);
      vi.advanceTimersByTime(100);
      expect(idle()).toBe(true);

      document.dispatchEvent(new MouseEvent('mousemove'));
      expect(idle()).toBe(false);
      vi.advanceTimersByTime(3000);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      expect(idle()).toBe(false);

      vi.advanceTimersByTime(3000);
      button('Pausar').focus();
      expect(idle()).toBe(false);
    });

    it('RF-05 no oculta los controles en pausa ni con un panel abierto', () => {
      vi.useFakeTimers();
      const idle = () => {
        vi.advanceTimersByTime(3000);
        TestBed.tick();
        return root.classList.contains('idle');
      };
      bridge.emitFullscreen(true);
      bridge.emitState({ paused: true });
      TestBed.tick();
      expect(idle()).toBe(false);

      bridge.emitState({ paused: false });
      button('Pistas').click();
      TestBed.tick();
      (document.activeElement as HTMLElement).blur();
      expect(idle()).toBe(false);
    });

    it('RF-06 elige la pista de audio en el panel', async () => {
      button('Pistas').click();
      await settle();
      const panel = query('app-tracks-panel');
      expect(button('English', panel).getAttribute('aria-pressed')).toBe('true');
      button('Español', panel).click();
      expect(bridge.commands).toEqual([{ type: 'selectAudio', trackId: 2 }]);
    });

    it('RF-06 dice si el vídeo no tiene audio', async () => {
      await ready({ audioTracks: [], audioTrackId: null });
      button('Pistas').click();
      await settle();
      expect(query('app-tracks-panel').textContent).toContain('Este vídeo no tiene audio');
    });

    it('RF-06 el panel de pistas se cierra al abrir otro vídeo', async () => {
      button('Pistas').click();
      await settle();
      await ready({ status: 'loading' });
      await ready();
      expect(root.querySelector('app-tracks-panel')).toBeNull();
    });

    it('RF-07 el foco entra en el panel y Escape lo devuelve a su botón', async () => {
      for (const [name, selector] of [
        ['Pistas', 'app-tracks-panel'],
        ['Atajos', 'app-shortcuts-help'],
      ]) {
        button(name).focus();
        button(name).click();
        await settle();
        expect(button(name).getAttribute('aria-expanded')).toBe('true');
        expect(query(selector).contains(document.activeElement)).toBe(true);
        await press('Escape');
        expect(root.querySelector(selector)).toBeNull();
        expect(document.activeElement).toBe(button(name));
      }
    });

    it('RF-07 solo hay un panel abierto y pulsar el vídeo lo cierra sin pausar', async () => {
      button('Pistas').click();
      await settle();
      button('Atajos').click();
      await settle();
      expect(root.querySelectorAll('[role="dialog"]')).toHaveLength(1);
      query('canvas').click();
      await settle();
      expect(root.querySelector('[role="dialog"]')).toBeNull();
      expect(bridge.commands).toEqual([]);
    });

    it('RF-07 Escape cierra primero el panel y después sale de pantalla completa', async () => {
      bridge.emitFullscreen(true);
      button('Pistas').click();
      await settle();
      await press('Escape');
      expect(bridge.fullscreenRequests).toEqual([]);
      await press('Escape');
      expect(bridge.fullscreenRequests).toEqual([false]);
    });

    it('RF-07 atiende los atajos de teclado', async () => {
      expect((await press(' ')).defaultPrevented).toBe(true);
      await press('ArrowLeft');
      await press('ArrowRight');
      await press('f');
      await press('o', { ctrlKey: true });
      expect(bridge.commands).toEqual([
        { type: 'pause' },
        { type: 'seekBy', deltaMs: -5000 },
        { type: 'seekBy', deltaMs: 5000 },
      ]);
      expect(bridge.fullscreenRequests).toEqual([true]);
      expect(bridge.dialogs).toBe(1);
    });

    it('RF-07 ignora la repetición en reproducir y pantalla completa', async () => {
      await press(' ', { repeat: true });
      await press('f', { repeat: true });
      expect(bridge.commands).toEqual([]);
      expect(bridge.fullscreenRequests).toEqual([]);
    });

    it('RF-07 deja el espacio a los botones y las flechas a las listas', async () => {
      button('Pausar').focus();
      expect((await press(' ')).defaultPrevented).toBe(false);
      query('select').focus();
      await press('ArrowLeft');
      expect(bridge.commands).toEqual([]);
    });

    it('RF-07 la ayuda enumera los atajos de macOS', async () => {
      TestBed.resetTestingModule();
      bridge = new FakeBridge();
      bridge.platform = 'darwin';
      await create();
      button('Atajos').click();
      await settle();
      expect(query('app-shortcuts-help').textContent).toContain('Cmd + O');
    });
  });

  describe('errores y arrastrar', () => {
    beforeEach(create);

    const expected: [PlayerErrorCode, string][] = [
      ['not-found', 'No se encuentra «a.mkv»'],
      ['no-permission', 'No hay permiso para leer «a.mkv»'],
      ['not-a-file', 'no es un archivo'],
      ['unrecognized', 'No se puede reproducir «a.mkv»'],
      ['no-video', 'No se ha encontrado imagen en «a.mkv»'],
      ['engine', 'El motor de vídeo ha fallado'],
    ];

    it.each(expected)('RF-01 explica el error %s y se puede cerrar', async (code, text) => {
      await ready({ status: 'empty', fileName: '', error: { code, fileName: 'a.mkv' } });
      const alert = query('[role="alert"]');
      expect(alert.textContent).toContain(text);
      button('Cerrar', alert).click();
      expect(bridge.dismissals).toBe(1);
      expect(button('Abrir vídeo').disabled).toBe(false);
    });

    it('RF-01 sin nombre de archivo el mensaje sigue siendo legible', async () => {
      await ready({ error: { code: 'engine', fileName: '' } });
      expect(query('[role="alert"]').textContent).toContain('al abrir el vídeo');
    });

    it('RF-01 abre el primer archivo arrastrado y señala el arrastre', async () => {
      const files = [new File([], 'uno.mkv'), new File([], 'dos.mkv')];
      expect((await drag('dragover', ['Files'])).defaultPrevented).toBe(true);
      expect(root.querySelector('.drop-hint')).not.toBeNull();
      expect((await drag('drop', ['Files'], files)).defaultPrevented).toBe(true);
      expect(root.querySelector('.drop-hint')).toBeNull();
      expect(bridge.dropped).toEqual([files[0]]);
    });

    it('RF-01 quita la señal al salir de la ventana', async () => {
      await drag('dragenter', ['Files']);
      await drag('dragleave', ['Files']);
      expect(root.querySelector('.drop-hint')).toBeNull();
    });

    it('RF-01 ignora lo que no son archivos', async () => {
      expect((await drag('dragover', ['text/plain'])).defaultPrevented).toBe(false);
      await drag('drop', ['text/plain']);
      expect(root.querySelector('.drop-hint')).toBeNull();
      expect(bridge.dropped).toEqual([]);
    });
  });

  describe('accesibilidad', () => {
    beforeEach(async () => {
      document.documentElement.lang = 'es';
      document.title = 'SubSync';
      await create();
    });

    const violations = async () => {
      const results = await axe.run(document.documentElement, {
        rules: { 'color-contrast': { enabled: false } },
      });
      return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
    };

    it('RF-07 sin vídeo pasa axe', async () => {
      expect(await violations()).toEqual([]);
    });

    it('RF-07 con vídeo y con cada panel pasa axe', async () => {
      await ready();
      expect(await violations()).toEqual([]);
      for (const name of ['Pistas', 'Atajos']) {
        button(name).click();
        await settle();
        expect(await violations()).toEqual([]);
      }
    });

    it('RF-07 con un error pasa axe', async () => {
      await ready({ error: { code: 'not-found', fileName: 'a.mkv' } });
      expect(await violations()).toEqual([]);
    });
  });
});
