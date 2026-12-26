// Entrega 0: prueba del motor en desarrollo, sobre el banco de pruebas (electron/lab).
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { SubsyncBridge } from '../../shared/bridge';
import type { PlayerState } from '../../shared/player';

// `window` de la página, con el puente del preload. Solo se usa dentro de `page.evaluate`.
declare const window: Window & typeof globalThis & { readonly subsync: SubsyncBridge };

const root = resolve(__dirname, '../..');
const video = join(root, 'tests', 'fixtures', 'generated', 'prueba.mkv');

let app: ElectronApplication;
let page: Page;
let configHome: string;

const playerState = (): Promise<PlayerState> =>
  page.evaluate(() => window.subsync.getPlayerState());

const videoStats = () => page.evaluate(() => window.subsync.getVideoStats());

const positionMs = async (): Promise<number> => (await playerState()).positionMs;

/** Posición junto al reloj de la página, para medir la velocidad real. */
const positionSample = () =>
  page.evaluate(async () => ({
    positionMs: (await window.subsync.getPlayerState()).positionMs,
    clockMs: performance.now(),
  }));

test.describe.serial('motor', () => {
  test.beforeAll(async () => {
    if (!existsSync(video)) {
      throw new Error(`Falta el vídeo de prueba ${video}. Genéralo con \`npm run fixtures\`.`);
    }
    execSync('npm run build:electron', { cwd: root, stdio: 'inherit' });

    const env: Record<string, string> = {};
    for (const [name, value] of Object.entries(process.env)) {
      // Algunos terminales (el de VS Code) la definen y Electron arrancaría como Node.
      if (value !== undefined && name !== 'ELECTRON_RUN_AS_NODE') env[name] = value;
    }
    env['SUBSYNC_LAB'] = '1';
    // Configuración aislada: no se toca la del usuario.
    configHome = mkdtempSync(join(tmpdir(), 'subsync-e2e-'));
    env['XDG_CONFIG_HOME'] = configHome;

    // Sin `chromiumSandbox`, Playwright añade `--no-sandbox` en Linux y la prueba no valdría.
    app = await _electron.launch({ args: ['.'], cwd: root, env, chromiumSandbox: true });

    // El diálogo del sistema no se puede manejar: devuelve directamente el vídeo de prueba.
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, video);

    page = await app.firstWindow();
    await page.getByRole('button', { name: 'Abrir vídeo' }).click();
    await expect.poll(async () => (await playerState()).status).toBe('ready');
  });

  test.afterAll(async () => {
    await app?.close();
    rmSync(configHome, { recursive: true, force: true });
  });

  test('M-1: vídeo por textura compartida con HTML encima y sin fotogramas perdidos', async () => {
    const first = (await videoStats()).presented;
    await expect.poll(async () => (await videoStats()).presented).toBeGreaterThan(first + 10);

    // El lienzo tiene imagen: se reduce a una miniatura y se cuentan los píxeles no negros.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const source = document.querySelector<HTMLCanvasElement>('#video-surface');
          const sample = document.createElement('canvas');
          sample.width = 64;
          sample.height = 36;
          const context = sample.getContext('2d', { willReadFrequently: true });
          if (!source || !context) return 0;
          context.drawImage(source, 0, 0, sample.width, sample.height);
          const { data } = context.getImageData(0, 0, sample.width, sample.height);
          let lit = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > 40) lit++;
          }
          return lit / (sample.width * sample.height);
        }),
      )
      .toBeGreaterThan(0.5);

    // El texto y el botón están por encima del lienzo, y el botón responde al clic.
    for (const selector of ['#overlay-text', '#overlay-button']) {
      await expect(page.locator(selector)).toBeVisible();
      const onTop = await page.locator(selector).evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return hit === element;
      });
      expect(onTop, `${selector} está encima del vídeo`).toBe(true);
    }
    await page.locator('#overlay-button').click();
    await expect(page.locator('#overlay-button')).toHaveText('Botón sobre el vídeo: 1');

    // Cinco segundos de reproducción: es la ventana de medida, no una espera a que algo ocurra.
    const before = { ...(await videoStats()), positionMs: await positionMs() };
    await page.waitForTimeout(5_000);
    const after = { ...(await videoStats()), positionMs: await positionMs() };

    const playedSeconds = (after.positionMs - before.positionMs) / 1000;
    const painted = after.presented - before.presented;
    test.info().annotations.push({
      type: 'fotogramas',
      description: `${painted} pintados en ${playedSeconds.toFixed(2)} s; ${after.dropped - before.dropped} descartados; motor ${after.backend}`,
    });
    console.log(test.info().annotations.at(-1)?.description);
    expect(playedSeconds).toBeGreaterThan(4);
    expect(after.dropped - before.dropped).toBe(0);
    // El contador del motor no ve lo que se pierda de camino a la página: se cuenta lo pintado
    // frente a los 30 fotogramas por segundo del vídeo, con margen para los extremos.
    expect(painted).toBeGreaterThan(playedSeconds * 30 * 0.95);
  });

  test('M-2: cambiar de audio, buscar, pausar y variar la velocidad', async () => {
    // Cambiar de audio conserva la posición.
    const { audioTracks, audioTrackId } = await playerState();
    const other = audioTracks.find((track) => track.id !== audioTrackId);
    expect(other, 'hay un segundo audio').toBeDefined();
    const before = await positionSample();
    await page.getByRole('button', { name: `Audio ${other?.id} (${other?.language})` }).click();
    await expect.poll(async () => (await playerState()).audioTrackId).toBe(other?.id);
    // Sigue avanzando desde donde estaba, sin saltos hacia atrás ni hacia delante.
    await expect.poll(positionMs).toBeGreaterThan(before.positionMs + 500);
    const after = await positionSample();
    expect(after.positionMs - before.positionMs).toBeLessThan(
      after.clockMs - before.clockMs + 1_000,
    );

    // Buscar el segundo 30.
    await page.getByRole('button', { name: 'Ir a 00:30' }).click();
    await expect.poll(positionMs).toBeGreaterThanOrEqual(30_000);
    expect(await positionMs()).toBeLessThan(33_000);

    // Pausar: la posición deja de avanzar.
    const toggle = page.getByRole('button', { name: 'Reproducir o pausar' });
    await toggle.click();
    await expect.poll(async () => (await playerState()).paused).toBe(true);
    // Margen para el último aviso de posición; después se observa que no cambie.
    await page.waitForTimeout(300);
    const paused = await positionMs();
    await page.waitForTimeout(1_000);
    const later = await positionMs();
    expect(
      Math.abs(later - paused),
      `en pausa pasó de ${paused} a ${later} ms`,
    ).toBeLessThanOrEqual(50);

    // Velocidad 2×, medida frente al reloj con margen amplio.
    await toggle.click();
    await expect.poll(async () => (await playerState()).paused).toBe(false);
    await page.getByLabel('Velocidad').selectOption('2');
    await expect.poll(async () => (await playerState()).speed).toBe(2);
    await expect.poll(positionMs).toBeGreaterThan(paused + 500);
    const start = await positionSample();
    await page.waitForTimeout(3_000);
    const end = await positionSample();
    const rate = (end.positionMs - start.positionMs) / (end.clockMs - start.clockMs);
    console.log(`Velocidad medida: ${rate.toFixed(2)}×`);
    expect(rate).toBeGreaterThan(1.6);
    expect(rate).toBeLessThan(2.4);
  });

  test('M-3: lista las pistas internas y distingue texto de imagen', async () => {
    const { audioTracks, subtitleTracks } = await playerState();
    expect(audioTracks.map((track) => track.language)).toEqual(['eng', 'spa']);
    expect(subtitleTracks.map(({ language, format }) => ({ language, format }))).toEqual([
      { language: 'spa', format: 'text' },
      { language: 'eng', format: 'text' },
      { language: 'fre', format: 'image' },
    ]);
  });

  test('aislamiento: la página no tiene Node y el puente solo expone funciones', async () => {
    const exposed = await page.evaluate(() => ({
      require: typeof (window as unknown as Record<string, unknown>)['require'],
      process: typeof (window as unknown as Record<string, unknown>)['process'],
      bridge: Object.entries(window.subsync).map(([name, value]) => [name, typeof value]),
    }));
    expect(exposed.require).toBe('undefined');
    expect(exposed.process).toBe('undefined');
    for (const [name, type] of exposed.bridge) {
      expect(type, `window.subsync.${name}`).toBe(name === 'platform' ? 'string' : 'function');
    }

    const main = await app.evaluate(({ app: electronApp, BrowserWindow }) => {
      // `getLastWebPreferences` no está en los tipos públicos de Electron.
      const contents = BrowserWindow.getAllWindows()[0]?.webContents as unknown as {
        getOSProcessId(): number;
        getLastWebPreferences?(): {
          contextIsolation?: boolean;
          nodeIntegration?: boolean;
          sandbox?: boolean;
        } | null;
      };
      return {
        noSandbox: electronApp.commandLine.hasSwitch('no-sandbox'),
        rendererPid: contents.getOSProcessId(),
        preferences: contents.getLastWebPreferences?.() ?? null,
      };
    });
    expect(main.noSandbox).toBe(false);
    if (process.platform === 'linux') {
      // 2 = filtro seccomp activo: el proceso de la página está de verdad aislado.
      expect(readFileSync(`/proc/${main.rendererPid}/status`, 'utf8')).toMatch(/^Seccomp:\s+2$/m);
    }

    test.skip(!main.preferences, 'Esta versión de Electron no da getLastWebPreferences');
    expect(main.preferences).toMatchObject({
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    });
  });
});
