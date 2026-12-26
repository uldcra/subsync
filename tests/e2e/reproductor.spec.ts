// Entrega 1 sobre la app real. Con SUBSYNC_APP=<ejecutable> prueba la versión empaquetada.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { SubsyncBridge } from '../../shared/bridge';
import { launch, VIDEO, type Harness } from './app';

let ui: Harness;
let app: ElectronApplication;
let page: Page;
let temp: string;

const state = () => ui.state();
const stats = () =>
  page.evaluate(() => (window as unknown as { subsync: SubsyncBridge }).subsync.getVideoStats());
const open = (path: string) => ui.open(path);
const openReady = () => ui.openReady();
const button = (name: string | RegExp) => ui.button(name);

test.beforeAll(() => {
  if (!existsSync(VIDEO)) throw new Error('Falta el vídeo de prueba: ejecuta `npm run fixtures`');
  temp = mkdtempSync(join(tmpdir(), 'subsync-e2e-'));
});
test.afterAll(() => rmSync(temp, { recursive: true, force: true }));

test.beforeEach(async () => {
  // Cada prueba empieza sin sesión guardada previa.
  ui = await launch(mkdtempSync(join(temp, 'config-')));
  ({ app, page } = ui);
});
test.afterEach(async () => {
  await app.close();
});

test('RF-01: abre un vídeo, lo pinta y no descarta fotogramas', async ({}, info) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.screenshot({ path: info.outputPath('inicio.png') });
  await openReady();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('prueba.mkv');
  const before = await stats();
  await page.waitForTimeout(5000);
  const after = await stats();
  expect(after.presented - before.presented).toBeGreaterThan(120);
  expect(after.dropped).toBe(0);
  await page.screenshot({ path: info.outputPath('listo.png') });
  expect(consoleErrors).toEqual([]);
});

test('RF-01: explica cada fallo y la app sigue funcionando', async ({}, info) => {
  const fake = join(temp, 'falso.mkv');
  writeFileSync(fake, 'esto no es un vídeo');
  const audio = join(temp, 'solo-audio.mka');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=2',
    audio,
  ]);

  for (const [path, code] of [
    [join(temp, 'no-existe.mkv'), 'not-found'],
    [temp, 'not-a-file'],
    [fake, 'unrecognized'],
    [audio, 'no-video'],
  ] as const) {
    await open(path);
    await expect.poll(async () => (await state()).error?.code).toBe(code);
    await expect(page.locator('app-error-notice').getByRole('alert')).toBeVisible();
  }
  expect((await state()).durationMs).toBe(0);
  await expect(button('Reproducir')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('error.png') });
  await openReady();
  await expect(page.locator('app-error-notice').getByRole('alert')).toHaveCount(0);
});

test('RF-02: reproduce, pausa, salta y busca', async () => {
  await openReady();
  await button('Pausar').click();
  await expect(button('Reproducir')).toBeVisible();
  const paused = (await state()).positionMs;
  await page.waitForTimeout(500);
  expect(Math.abs((await state()).positionMs - paused)).toBeLessThan(100);

  await button('Avanzar 5 segundos').click();
  await expect.poll(async () => (await state()).positionMs - paused).toBeGreaterThan(4900);
  await button('Retroceder 5 segundos').click();
  await expect.poll(async () => Math.abs((await state()).positionMs - paused)).toBeLessThan(150);

  await page.getByRole('slider', { name: 'Posición del vídeo' }).fill('30000');
  await expect.poll(async () => Math.abs((await state()).positionMs - 30000)).toBeLessThan(150);
});

test('RF-02: llega al final y vuelve a empezar', async () => {
  await openReady();
  await page.getByRole('slider', { name: 'Posición del vídeo' }).fill('59000');
  await expect(button('Reproducir')).toBeVisible();
  await button('Reproducir').click();
  await expect.poll(async () => (await state()).positionMs).toBeLessThan(5000);
  expect((await state()).paused).toBe(false);
});

test('RF-03: volumen y silencio', async () => {
  await openReady();
  await page.getByRole('slider', { name: 'Volumen' }).fill('35');
  await expect.poll(async () => (await state()).volume).toBe(35);
  await button(/silenci/i).click();
  await expect.poll(async () => (await state()).muted).toBe(true);
  await page.getByRole('slider', { name: 'Volumen' }).fill('50');
  await expect.poll(async () => (await state()).muted).toBe(false);
});

test('RF-04: las siete velocidades', async () => {
  await openReady();
  const select = page.getByRole('combobox', { name: 'Velocidad' });
  await expect(select.locator('option')).toHaveText([
    '0,5×',
    '0,75×',
    '1×',
    '1,25×',
    '1,5×',
    '1,75×',
    '2×',
  ]);
  for (const [label, speed] of [
    ['0,5×', 0.5],
    ['1,75×', 1.75],
    ['2×', 2],
  ] as const) {
    await select.selectOption({ label });
    await expect.poll(async () => (await state()).speed).toBe(speed);
  }
});

test('RF-05: pantalla completa con botón, F y Escape', async ({}, info) => {
  await openReady();
  const isFull = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isFullScreen());
  await button('Pantalla completa').click();
  await expect.poll(isFull).toBe(true);
  await expect(page.getByRole('banner')).toBeHidden();
  await page.screenshot({ path: info.outputPath('completa.png') });
  await page.keyboard.press('Escape');
  await expect.poll(isFull).toBe(false);
  await expect(page.getByRole('banner')).toBeVisible();
  await page.keyboard.press('f');
  await expect.poll(isFull).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(isFull).toBe(false);
});

test('RF-05: los controles se ocultan sin actividad y vuelven', async () => {
  await openReady();
  await button('Pantalla completa').click();
  await page.keyboard.press('ArrowRight');
  const controls = page.locator('app-player-controls');
  await expect(controls).toHaveCSS('opacity', '0', { timeout: 8000 });
  await page.keyboard.press('Tab');
  await expect(controls).toHaveCSS('opacity', '1');
});

test('RF-06: cambia de audio sin perder la posición', async ({}, info) => {
  await openReady();
  await button('Pausar').click();
  await page.getByRole('slider', { name: 'Posición del vídeo' }).fill('20000');
  await expect.poll(async () => Math.abs((await state()).positionMs - 20000)).toBeLessThan(150);
  await button('Pistas').click();
  await page.screenshot({ path: info.outputPath('pistas.png') });
  await page.getByRole('group', { name: 'Audio' }).getByRole('button', { name: 'Español' }).click();
  await expect.poll(async () => (await state()).audioTrackId).toBe(2);
  await expect(
    page.getByRole('group', { name: 'Audio' }).getByRole('button', { name: 'Español' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  expect(Math.abs((await state()).positionMs - 20000)).toBeLessThan(200);
});

test('RF-07: atajos, foco y ventana mínima', async ({}, info) => {
  await openReady();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state()).paused).toBe(true);

  await button('Atajos').focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /atajos/i });
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath('atajos.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button('Atajos')).toBeFocused();

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(800, 560));
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(800);
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return [...document.querySelectorAll('button, select, input')]
      .map((element) => element.getBoundingClientRect())
      .some((r) => r.right > root.clientWidth + 1 || r.bottom > root.clientHeight + 1);
  });
  expect(overflow).toBe(false);
  await page.screenshot({ path: info.outputPath('minima.png') });

  // Todos los controles activos se alcanzan con el tabulador.
  const total = await page
    .locator('button:enabled:visible, select:enabled:visible, input:enabled:visible')
    .count();
  const seen = new Set<string>();
  for (let i = 0; i < total + 2; i++) {
    await page.keyboard.press('Tab');
    seen.add(
      await page.evaluate(() => {
        const element = document.activeElement;
        return element === document.body || !element
          ? ''
          : String([...document.querySelectorAll('*')].indexOf(element));
      }),
    );
  }
  seen.delete('');
  expect(seen.size).toBe(total);
});

test('RF-07: sin infracciones de accesibilidad, contraste incluido', async () => {
  // axe se evalúa por el puente de depuración: la CSP impide añadirlo como script.
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(resolve('node_modules/axe-core/axe.min.js'), 'utf8');
  const check = async () =>
    page.evaluate(async (): Promise<string[]> => {
      const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
      const { violations } = await axe.run(document, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      });
      return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
    });
  await page.evaluate(source);
  expect(await check()).toEqual([]);
  await openReady();
  await button('Pausar').click();
  expect(await check()).toEqual([]);
  await button('Pistas').click();
  expect(await check()).toEqual([]);
  await button('Atajos').click();
  expect(await check()).toEqual([]);
});

test('accesibilidad: F, + y − se pueden desactivar y se recuerda', async () => {
  await openReady();
  await button('Atajos').click();
  const toggle = button('Usar F, + y − como atajos');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');

  await page.keyboard.press('f');
  // Espacio sigue actuando: cuando ha hecho efecto, F ya habría entrado en pantalla completa.
  await page.locator('main').focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state()).paused).toBe(true);
  await expect(button('Pantalla completa')).toBeVisible();

  await page.reload();
  await button('Atajos').click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await expect(button('Salir de pantalla completa')).toBeAttached();
});
