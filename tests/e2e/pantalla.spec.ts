// Entrega 0 (M-4 y 1080p) sobre la app real, con el sandbox de Chromium activo.
// Necesita una pantalla real de 1080p o más: en la virtual el vídeo sale negro.
// Con SUBSYNC_APP=<ejecutable> prueba la versión empaquetada o la instalada.
import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VIDEO_SURFACE_ID, type SubsyncBridge } from '../../shared/bridge';
import { launch, VIDEO, type Harness } from './app';

let ui: Harness;
let temp: string;

const stats = () =>
  ui.page.evaluate(() => (window as unknown as { subsync: SubsyncBridge }).subsync.getVideoStats());

test.beforeAll(async () => {
  if (!existsSync(VIDEO)) throw new Error('Falta el vídeo de prueba: ejecuta `npm run fixtures`');
  temp = mkdtempSync(join(tmpdir(), 'subsync-e2e-'));
  ui = await launch(temp, true);
});
test.afterAll(async () => {
  await ui?.app.close();
  rmSync(temp, { recursive: true, force: true });
});

test('el proceso de la página corre dentro del sandbox', async () => {
  const main = await ui.app.evaluate(({ app, BrowserWindow }) => ({
    noSandbox: app.commandLine.hasSwitch('no-sandbox'),
    rendererPid: BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId(),
  }));
  expect(main.noSandbox).toBe(false);
  if (process.platform === 'linux') {
    // 2 = filtro seccomp activo.
    expect(readFileSync(`/proc/${main.rendererPid}/status`, 'utf8')).toMatch(/^Seccomp:\s+2$/m);
  }
});

test('1080p en pantalla completa, sin fotogramas perdidos y con HTML encima', async () => {
  const screen = await ui.app.evaluate(({ screen: displays }) => {
    const { size, scaleFactor } = displays.getPrimaryDisplay();
    return { width: size.width * scaleFactor, height: size.height * scaleFactor };
  });
  test.skip(screen.width < 1920 || screen.height < 1080, 'La pantalla no llega a 1080p');

  await ui.openReady();
  await ui.page.keyboard.press('f');

  // El tamaño del lienzo es el del fotograma que entrega el motor.
  const surface = ui.page.locator(`#${VIDEO_SURFACE_ID}`);
  const size = () =>
    surface.evaluate((canvas) => {
      const { width, height } = canvas as HTMLCanvasElement;
      return { width, height };
    });
  await expect.poll(async () => (await size()).width).toBeGreaterThanOrEqual(1920);
  expect((await size()).height).toBeGreaterThanOrEqual(1080);

  // El lienzo tiene imagen: no basta con que se cuenten fotogramas.
  const lit = await surface.evaluate((canvas) => {
    const sample = document.createElement('canvas');
    sample.width = 64;
    sample.height = 36;
    const context = sample.getContext('2d', { willReadFrequently: true });
    if (!context) return 0;
    context.drawImage(canvas as HTMLCanvasElement, 0, 0, sample.width, sample.height);
    const { data } = context.getImageData(0, 0, sample.width, sample.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > 40) count++;
    }
    return count / (sample.width * sample.height);
  });
  expect(lit).toBeGreaterThan(0.5);

  // Diez segundos de reproducción: es la ventana de medida.
  const before = { ...(await stats()), positionMs: (await ui.state()).positionMs };
  await ui.page.waitForTimeout(10_000);
  const after = { ...(await stats()), positionMs: (await ui.state()).positionMs };
  const seconds = (after.positionMs - before.positionMs) / 1000;
  const painted = after.presented - before.presented;
  const { width, height } = await size();
  console.log(
    `${width}×${height}: ${painted} pintados en ${seconds.toFixed(2)} s; ` +
      `${after.dropped - before.dropped} descartados; motor ${after.backend}`,
  );
  expect(seconds).toBeGreaterThan(9);
  expect(after.dropped - before.dropped).toBe(0);
  // Se cuenta lo pintado frente a los 30 fotogramas por segundo, con margen para los extremos.
  expect(painted).toBeGreaterThan(seconds * 30 * 0.95);

  // Un control HTML sobre el vídeo recibe el clic.
  const box = await surface.boundingBox();
  await ui.page.mouse.move((box?.width ?? 0) / 2, (box?.height ?? 0) / 2);
  await ui.button('Pausar').click();
  await expect.poll(async () => (await ui.state()).paused).toBe(true);
});
