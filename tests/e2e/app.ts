// Ayudante común de las pruebas sobre la app real.
// Con SUBSYNC_APP=<ejecutable> se prueba la versión empaquetada.
import {
  _electron,
  expect,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import { resolve } from 'node:path';
import type { SubsyncBridge } from '../../shared/bridge';
import type { PlayerState } from '../../shared/player';

export const VIDEO = resolve('tests/fixtures/generated/prueba.mkv');
const packaged = process.env['SUBSYNC_APP'];
// Playwright añade `--no-sandbox` en Linux si no se le pide lo contrario. Con SUBSYNC_SANDBOX=1
// todas las pruebas usan el sandbox, como la app instalada.
const sandboxed = process.env['SUBSYNC_SANDBOX'] === '1';

export interface Harness {
  readonly app: ElectronApplication;
  readonly page: Page;
  state(): Promise<PlayerState>;
  button(name: string | RegExp): Locator;
  /** Pulsa «Abrir vídeo» con el diálogo nativo simulado. */
  open(path: string): Promise<void>;
  /** Abre y espera a que se esté reproduciendo. */
  openReady(path?: string): Promise<void>;
}

/** Arranca la app con la configuración en `configHome`, sin tocar la del usuario. */
export async function launch(configHome: string, chromiumSandbox = sandboxed): Promise<Harness> {
  const env: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    ),
    XDG_CONFIG_HOME: configHome,
  };
  const app = await _electron.launch(
    packaged
      ? { executablePath: resolve(packaged), args: [], env, chromiumSandbox }
      : { args: ['.'], env, chromiumSandbox },
  );
  const page = await app.firstWindow();
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  await expect(button('Abrir vídeo').first()).toBeVisible();

  const state = () =>
    page.evaluate(() => (window as unknown as { subsync: SubsyncBridge }).subsync.getPlayerState());
  const open = async (path: string) => {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, path);
    await page.getByRole('button', { name: 'Abrir vídeo' }).first().click();
  };
  const openReady = async (path = VIDEO) => {
    await open(path);
    await expect.poll(async () => (await state()).status).toBe('ready');
    await expect.poll(async () => (await state()).positionMs).toBeGreaterThan(300);
  };
  return { app, page, state, button, open, openReady };
}
