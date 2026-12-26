// Pruebas de extremo a extremo sobre la app Electron (`npm run e2e`).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  // Una sola app a la vez: comparten GPU y salida de audio.
  workers: 1,
  fullyParallel: false,
  // Un fallo intermitente del motor es un fallo: no se reintenta.
  retries: 0,
  forbidOnly: !!process.env['CI'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
});
