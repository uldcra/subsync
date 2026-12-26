// Entregas 2 a 6, RF-36 y RF-37 sobre la app real. Los SRT son copias en una carpeta temporal.
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch, VIDEO, type Harness } from './app';

/** Inicio y final en segundos, y el texto. */
type CueSpec = readonly [number, number, string];
type Times = [number, number][];

let ui: Harness;
let temp: string;
let configHome: string;
let folder: string;

test.beforeAll(() => {
  if (!existsSync(VIDEO)) throw new Error('Falta el vídeo de prueba: ejecuta `npm run fixtures`');
  temp = mkdtempSync(join(tmpdir(), 'subsync-e2e-'));
});
test.afterAll(() => rmSync(temp, { recursive: true, force: true }));

test.beforeEach(async () => {
  configHome = mkdtempSync(join(temp, 'config-'));
  folder = mkdtempSync(join(temp, 'srt-'));
  ui = await launch(configHome);
});
test.afterEach(async () => {
  // `exit` no pasa por el aviso de cambios sin guardar; puede que la app ya no esté.
  await ui.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);
  await ui.app.close().catch(() => undefined);
});

// ---- Archivos SRT ----

const stamp = (seconds: number): string => {
  const ms = Math.round(seconds * 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  return `00:${two(Math.floor(ms / 60_000))}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};

const srtText = (cues: readonly CueSpec[]): string =>
  cues
    .map(([start, end, text], i) => `${i + 1}\n${stamp(start)} --> ${stamp(end)}\n${text}\n`)
    .join('\n');

function writeSrt(name: string, cues: readonly CueSpec[]): string {
  const path = join(folder, `${name}.srt`);
  writeFileSync(path, srtText(cues));
  return path;
}

/** Tiempos en milisegundos tal como están en el archivo. */
function savedTimes(path: string): Times {
  const ms = (h: string, m: string, s: string, f: string) =>
    ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(f);
  return [
    ...readFileSync(path, 'utf8').matchAll(
      /(\d+):(\d\d):(\d\d),(\d{3}) --> (\d+):(\d\d):(\d\d),(\d{3})/g,
    ),
  ].map((m) => [ms(m[1]!, m[2]!, m[3]!, m[4]!), ms(m[5]!, m[6]!, m[7]!, m[8]!)]);
}

/** Tres frases de 2 s que empiezan en los segundos dados. */
const three = (a: number, b: number, c: number, prefix = 'Frase'): CueSpec[] => [
  [a, a + 2, `${prefix} primera`],
  [b, b + 2, `${prefix} segunda`],
  [c, c + 2, `${prefix} tercera`],
];

// ---- Interfaz ----

async function pauseAt(ms: number): Promise<void> {
  const pause = ui.page.getByRole('button', { name: 'Pausar', exact: true });
  if (await pause.isVisible()) await pause.click();
  await expect.poll(async () => (await ui.state()).paused).toBe(true);
  await ui.page.getByRole('slider', { name: 'Posición del vídeo' }).fill(String(ms));
  await expect.poll(async () => Math.abs((await ui.state()).positionMs - ms)).toBeLessThan(150);
}

async function openPaused(path = VIDEO): Promise<void> {
  await ui.openReady(path);
  await pauseAt(0);
}

const simulateOpenDialog = (paths: string[]) =>
  ui.app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
  }, paths);

const simulateSaveDialog = (path: string) =>
  ui.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, path);

const tracksButton = () => ui.page.getByRole('button', { name: 'Pistas', exact: true });

async function importSrt(...paths: string[]): Promise<void> {
  await tracksButton().click();
  await simulateOpenDialog(paths);
  await ui.button('Importar archivo').click();
  const files = ui.page.getByRole('list', { name: 'Archivos importados' });
  for (const path of paths) {
    await expect(files.getByTitle(path.split('/').at(-1)!, { exact: true })).toBeVisible();
  }
  await tracksButton().click();
  await expect(ui.page.locator('app-tracks-panel')).toHaveCount(0);
}

const openEditor = async () => {
  await ui.page.getByRole('button', { name: 'Editor', exact: true }).click();
  await expect(ui.page.locator('app-timeline')).toBeVisible();
};

const tab = (name: string) =>
  ui.page
    .getByRole('group', { name: 'Pista que se edita' })
    .getByRole('button', { name: new RegExp(`^${name}\\b`) });

const rows = () => ui.page.getByRole('list', { name: 'Frases' }).locator('button.row');

async function selectRow(index: number): Promise<void> {
  await rows().nth(index).click();
  await expect(rows().nth(index)).toHaveAttribute('aria-current', 'true');
}

const scope = (name: string) =>
  ui.page.getByRole('group', { name: 'Qué mover' }).getByRole('button', { name, exact: true });

const nudge = (name: string) =>
  ui.page.getByRole('group', { name: 'Desplazar' }).getByRole('button', { name, exact: true });

const undoButton = () => ui.page.getByRole('button', { name: 'Deshacer', exact: true });
const redoButton = () => ui.page.getByRole('button', { name: 'Rehacer', exact: true });
const saveButton = () => ui.page.getByRole('button', { name: 'Guardar', exact: true });
const editorStatus = () => ui.page.locator('app-editor-panel .status');

const lane = (name: string) =>
  ui.page.getByRole('group', { name: `Pista ${name}. Flechas para cambiar de frase` });

const block = (name: string, index: number) => lane(name).locator('button.block').nth(index);

/** Inicio y final, en milisegundos, de los bloques que pinta la línea de tiempo. */
async function times(name: string): Promise<Times> {
  const labels = await lane(name)
    .locator('button.block')
    .evaluateAll((blocks) => blocks.map((item) => item.getAttribute('aria-label') ?? ''));
  return labels.map((label) => {
    const match = /de (\d+):(\d\d),(\d{3}) a (\d+):(\d\d),(\d{3})$/.exec(label)!;
    const ms = (i: number) =>
      (Number(match[i]) * 60 + Number(match[i + 1])) * 1000 + Number(match[i + 2]);
    return [ms(1), ms(4)];
  });
}

/** Comprueba los inicios en segundos que se ven en la línea de tiempo. */
const expectStarts = (name: string, seconds: number[]) =>
  expect
    .poll(async () => (await times(name)).map(([start]) => start))
    .toEqual(seconds.map((value) => Math.round(value * 1000)));

const expectTimes = (name: string, expected: Times) =>
  expect.poll(() => times(name)).toEqual(expected);

/** Vídeo en pausa, los SRT importados y el editor abierto. */
async function prepare(tracks: Record<string, readonly CueSpec[]>): Promise<string[]> {
  const paths = Object.entries(tracks).map(([name, cues]) => writeSrt(name, cues));
  await openPaused();
  await importSrt(...paths);
  await openEditor();
  await tab(Object.keys(tracks)[0]!).click();
  return paths;
}

const resize = async (width: number, height: number) => {
  await ui.app.evaluate(
    ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setSize(size[0]!, size[1]!),
    [width, height],
  );
  await expect.poll(() => ui.page.evaluate(() => innerWidth)).toBeLessThanOrEqual(width);
};

/** Todo lo guardado por la app, para saber cuándo está en disco. */
function storedData(): string {
  return readdirSync(configHome, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.includes('datos') && name.endsWith('.json'))
    .map((name) => {
      try {
        const path = join(configHome, name);
        return statSync(path).isFile() ? readFileSync(path, 'utf8') : '';
      } catch {
        // Un temporal de la escritura atómica que ya no está.
        return '';
      }
    })
    .join('\n');
}

// ---- Pistas (RF-10 a RF-18) ----

test('RF-10 a RF-17: dos SRT, Windows-1252, posición, intercambio, color y tamaño', async ({}, info) => {
  const { page } = ui;
  const top = writeSrt('arriba', [[10, 14, 'Frase de la primera pista']]);
  const latin = join(folder, 'latina.srt');
  const phrase = 'Mañana el niño pidió café, ¿sí?';
  writeFileSync(latin, Buffer.from(srtText([[10, 14, phrase]]), 'latin1'));

  await openPaused();
  await pauseAt(11_000);
  await importSrt(top);
  await importSrt(latin);

  const zones = page.locator('app-subtitle-overlay .zone');
  const flat = (index: number) =>
    expect.poll(async () => (await zones.nth(index).innerText()).replace(/\s+/g, ' ').trim());
  // La primera importada queda abajo y la segunda arriba.
  await flat(0).toBe(phrase);
  await flat(1).toBe('Frase de la primera pista');

  await tracksButton().click();
  await expect(page.getByRole('combobox', { name: 'Codificación de latina.srt' })).toHaveValue(
    'windows-1252',
  );
  await expect(page.getByRole('combobox', { name: 'Codificación de arriba.srt' })).toHaveValue(
    'utf-8',
  );

  await ui.button('Intercambiar arriba y abajo').click();
  await flat(0).toBe('Frase de la primera pista');
  await flat(1).toBe(phrase);
  // Elegir la posición ocupada también intercambia.
  await page
    .getByRole('group', { name: 'Subtítulo de arriba' })
    .getByRole('button', { name: 'latina', exact: true })
    .click();
  await flat(0).toBe(phrase);
  await flat(1).toBe('Frase de la primera pista');

  await page
    .getByRole('group', { name: 'Color de latina' })
    .getByRole('button', { name: 'Celeste' })
    .click();
  await expect(zones.nth(0).locator('.split')).toHaveCSS('color', 'rgb(127, 220, 240)');

  const layer = page.locator('app-subtitle-overlay .layer');
  const size = () => layer.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const base = await size();
  await ui.button('Aumentar el texto').click();
  await ui.button('Aumentar el texto').click();
  await expect(page.locator('app-tracks-panel output')).toHaveText('1,2×');
  expect(await size()).toBeCloseTo(base * 1.2, 1);
  await ui.button('Guardar como predeterminado').click();
  await expect(ui.button('Es el predeterminado')).toBeVisible();
  await ui.button('Reducir el texto').click();
  await expect(page.locator('app-tracks-panel output')).toHaveText('1,1×');
  await page.screenshot({ path: info.outputPath('pistas.png') });
  await tracksButton().click();

  await openEditor();
  await tab('latina').click();
  await expect(rows().first()).toContainText(phrase);
  await expect(tab('latina').locator('.dot')).toHaveCSS('background-color', 'rgb(127, 220, 240)');
});

// ---- Desfases (RF-30 a RF-35) ----

for (const [id, scopeName, expected] of [
  ['CA-31a', 'Esta y las siguientes', [10, 16, 21]],
  ['CA-31b', 'Solo esta', [10, 16, 20]],
  ['CA-31c', 'Toda la pista', [11, 16, 21]],
] as const) {
  test(`${id}: mover la segunda +1 s con «${scopeName}»`, async () => {
    await prepare({ alfa: three(10, 15, 20) });
    await expectStarts('alfa', [10, 15, 20]);
    await selectRow(1);
    await scope(scopeName).click();
    await nudge('+1 s').click();
    await expectStarts('alfa', [...expected]);
    // Las duraciones se conservan.
    expect((await times('alfa')).map(([start, end]) => end - start)).toEqual([2000, 2000, 2000]);
    await undoButton().click();
    await expectStarts('alfa', [10, 15, 20]);
    await expect(undoButton()).toBeDisabled();
  });
}

test('CA-32: el desplazamiento se detiene en 0 y avisa', async () => {
  await prepare({ alfa: [three(0.4, 3, 5)[0]!, three(0.4, 3, 5)[1]!] });
  await selectRow(0);
  await scope('Toda la pista').click();
  await nudge('−1 s').click();
  await expectStarts('alfa', [0, 2.6]);
  await expect(ui.page.locator('app-timeline .help')).toContainText('inicio del vídeo');
});

test('CA-33: al adelantar a otra, la lista se reordena y renumera', async () => {
  await prepare({ alfa: three(10, 15, 20) });
  await selectRow(0);
  await scope('Solo esta').click();
  for (let i = 0; i < 7; i++) await nudge('+1 s').click();
  await expectStarts('alfa', [15, 17, 20]);
  await expect(rows().locator('.number')).toHaveText(['1', '2', '3']);
  await expect(rows().locator('.start')).toHaveText(['00:15', '00:17', '00:20']);
  await expect(rows().locator('.text')).toHaveText([
    'Frase segunda',
    'Frase primera',
    'Frase tercera',
  ]);
});

test('CA-35: «dos puntos» deja fija la primera y escala el resto', async () => {
  await prepare({ alfa: three(10, 20, 30) });
  await selectRow(1);
  await scope('Dos puntos').click();
  await nudge('+1 s').click();
  await expectTimes('alfa', [
    [10_000, 12_000],
    [21_000, 23_000],
    [32_000, 34_000],
  ]);
});

// ---- Convertir velocidad (RF-36) ----

const convertButton = () => ui.button('Convertir velocidad…');
const speedDialog = () => ui.page.getByRole('dialog', { name: 'Convertir velocidad' });

async function convert(label = 'De 25 a 23,976 fps'): Promise<void> {
  await convertButton().click();
  await speedDialog().getByRole('combobox', { name: 'Velocidad' }).selectOption({ label });
  await speedDialog().getByRole('button', { name: 'Convertir', exact: true }).click();
  await expect(speedDialog()).toBeHidden();
}

const ORIGINAL: CueSpec[] = [
  [10, 13, 'Frase primera'],
  [20, 22, 'Frase segunda'],
  [30, 34, 'Frase tercera'],
];
const ORIGINAL_MS: Times = [
  [10_000, 13_000],
  [20_000, 22_000],
  [30_000, 34_000],
];
const CONVERTED_MS: Times = [
  [10_427, 13_555],
  [20_854, 22_940],
  [31_281, 35_452],
];

test('CA-36: de 25 a 23,976 fps escala inicios y duraciones, con un solo deshacer', async () => {
  const [path] = await prepare({ alfa: ORIGINAL });
  await convert();
  await expectTimes('alfa', CONVERTED_MS);
  await expect(convertButton()).toBeFocused();
  await saveButton().click();
  await expect.poll(() => savedTimes(path!)).toEqual(CONVERTED_MS);
  await undoButton().click();
  await expectTimes('alfa', ORIGINAL_MS);
  await expect(undoButton()).toBeDisabled();
});

test('CA-36: avisa de las frases que empiezan tras el final del vídeo y no las borra', async () => {
  await prepare({
    alfa: [
      [10, 12, 'Frase primera'],
      [58, 59, 'Frase del final'],
    ],
  });
  await convert();
  await expect(ui.page.locator('app-timeline .help')).toHaveText(
    '1 frase de alfa empieza después del final del vídeo.',
  );
  await expect(rows()).toHaveCount(2);
  await expect(rows().nth(1)).toContainText('Frase del final');
  await expect(rows().locator('.start').nth(1)).toHaveText('01:00');
});

test('CA-36: Escape y Cancelar cierran sin cambios y el foco vuelve al botón', async () => {
  await prepare({ alfa: ORIGINAL });
  for (const close of [
    () => ui.page.keyboard.press('Escape'),
    () => speedDialog().getByRole('button', { name: 'Cancelar' }).click(),
  ]) {
    await convertButton().click();
    await expect(speedDialog()).toBeVisible();
    await close();
    await expect(speedDialog()).toBeHidden();
    await expect(convertButton()).toBeFocused();
    await expectTimes('alfa', ORIGINAL_MS);
    await expect(undoButton()).toBeDisabled();
    await expect(editorStatus()).toHaveText('Sin cambios');
  }
});

// ---- Las dos pistas (RF-37) ----

const PAIR = { alfa: three(10, 20, 30, 'Alfa'), beta: three(10.5, 20.5, 30.5, 'Beta') };

const expectBoth = async (alfa: number[], beta: number[]) => {
  await expectStarts('alfa', alfa);
  await expectStarts('beta', beta);
};

test('CA-37: un ajuste mueve las dos pistas y un solo deshacer y rehacer las lleva juntas', async () => {
  await prepare(PAIR);
  await scope('Las dos pistas').click();
  await expect(scope('Las dos pistas')).toHaveAttribute('aria-pressed', 'true');
  await selectRow(1);
  await nudge('+1 s').click();
  await expectBoth([10, 21, 31], [10.5, 21.5, 31.5]);
  await undoButton().click();
  await expectBoth([10, 20, 30], [10.5, 20.5, 30.5]);
  await expect(undoButton()).toBeDisabled();
  await redoButton().click();
  await expectBoth([10, 21, 31], [10.5, 21.5, 31.5]);
  await expect(redoButton()).toBeDisabled();
  await expect(tab('beta')).toContainText('cambios sin guardar');
});

test('CA-37: convertir velocidad con las dos pistas se deshace de una vez', async () => {
  await prepare(PAIR);
  await scope('Las dos pistas').click();
  await convert();
  await expectBoth([10.427, 20.854, 31.281], [10.948, 21.376, 31.803]);
  await undoButton().click();
  await expectBoth([10, 20, 30], [10.5, 20.5, 30.5]);
});

test('CA-37: el límite a 0 es conjunto', async () => {
  await prepare({
    alfa: [
      [1.5, 2.5, 'Alfa primera'],
      [4, 5, 'Alfa segunda'],
    ],
    beta: [
      [0.4, 1.4, 'Beta primera'],
      [3, 4, 'Beta segunda'],
    ],
  });
  await scope('Las dos pistas').click();
  await scope('Toda la pista').click();
  await selectRow(0);
  await nudge('−1 s').click();
  // La que antes llega a 0 frena a las dos.
  await expectBoth([1.1, 3.6], [0, 2.6]);
  await expect(ui.page.locator('app-timeline .help')).toContainText('inicio del vídeo');
});

test('CA-37: tras editar la otra pista, deshacer solo afecta a la editada', async () => {
  await prepare(PAIR);
  await scope('Las dos pistas').click();
  await selectRow(1);
  await nudge('+1 s').click();
  await expectBoth([10, 21, 31], [10.5, 21.5, 31.5]);

  await scope('Las dos pistas').click();
  await tab('beta').click();
  await selectRow(1);
  await nudge('+1 s').click();
  await expectBoth([10, 21, 31], [10.5, 22.5, 32.5]);

  await tab('alfa').click();
  await undoButton().click();
  await expectBoth([10, 20, 30], [10.5, 22.5, 32.5]);
});

test('CA-37: «Las dos pistas» está desactivado sin otra pista visible', async () => {
  const { page } = ui;
  await prepare({ alfa: PAIR.alfa });
  await expect(scope('Las dos pistas')).toBeDisabled();
  await importSrt(writeSrt('beta', PAIR.beta));
  await tab('alfa').click();
  await expect(scope('Las dos pistas')).toBeEnabled();
  await tracksButton().click();
  await page
    .getByRole('group', { name: 'Subtítulo de arriba' })
    .getByRole('button', { name: 'Ninguno' })
    .click();
  await expect(scope('Las dos pistas')).toBeDisabled();
});

// ---- Guardar y recuperar (RF-50 a RF-53) ----

test('RF-50: guardar conserva el formato y deja una sola copia del original', async () => {
  const path = join(folder, 'alfa.srt');
  const original = srtText([
    [10, 12, '<i>Primera</i>\ncon dos líneas'],
    [20, 22, 'Segunda'],
  ])
    .concat('\n')
    .replaceAll('\n', '\r\n');
  writeFileSync(path, original);
  const backup = join(folder, 'alfa.original.srt');

  await openPaused();
  await importSrt(path);
  await openEditor();
  await saveButton().click();
  await expect(ui.page.locator('app-message-bar')).toContainText('guardado');
  expect(readFileSync(path, 'utf8')).toBe(original);

  await selectRow(1);
  await nudge('+1 s').click();
  await expect(editorStatus()).toHaveText('Cambios sin guardar');
  await saveButton().click();
  await expect(editorStatus()).toHaveText('Sin cambios');
  expect(readFileSync(path, 'utf8')).toBe(
    original.replace('00:00:20,000', '00:00:21,000').replace('00:00:22,000', '00:00:23,000'),
  );
  expect(readFileSync(backup, 'utf8')).toBe(original);

  // Ctrl+S, y sin una segunda copia.
  await nudge('+0,1 s').click();
  await ui.page.keyboard.press('Control+s');
  await expect.poll(() => savedTimes(path)[1]).toEqual([21_100, 23_100]);
  expect(readFileSync(backup, 'utf8')).toBe(original);
  expect(readdirSync(folder).sort()).toEqual(['alfa.original.srt', 'alfa.srt']);
});

test('RF-51: «Guardar como…» crea otro archivo y no toca el original', async () => {
  const [path] = await prepare({ alfa: three(10, 20, 30) });
  const original = readFileSync(path!, 'utf8');
  await selectRow(0);
  await scope('Toda la pista').click();
  await nudge('+1 s').click();
  const copy = join(folder, 'copia.srt');
  await simulateSaveDialog(copy);
  await ui.button('Guardar como…').click();
  await expect(editorStatus()).toHaveText('Sin cambios');
  expect(savedTimes(copy).map(([start]) => start)).toEqual([11_000, 21_000, 31_000]);
  expect(readFileSync(path!, 'utf8')).toBe(original);
  await expect(ui.page.locator('app-editor-panel .file-name')).toHaveText('copia.srt');
});

const unsavedDialog = () => ui.page.getByRole('dialog', { name: 'Cambios sin guardar' });
const answer = (name: string) => unsavedDialog().getByRole('button', { name, exact: true }).click();

async function makeDirty(): Promise<string> {
  const [path] = await prepare({ alfa: three(10, 20, 30) });
  await selectRow(0);
  await nudge('+1 s').click();
  await expect(editorStatus()).toHaveText('Cambios sin guardar');
  return path!;
}

test('RF-52: pregunta al quitar una pista y al cambiar de vídeo', async () => {
  const path = await makeDirty();
  const original = readFileSync(path, 'utf8');
  const other = join(folder, 'otro.mkv');
  copyFileSync(VIDEO, other);
  const heading = ui.page.getByRole('heading', { level: 1 });

  await ui.open(other);
  await answer('Cancelar');
  await expect(unsavedDialog()).toBeHidden();
  await expect(heading).toHaveText('prueba.mkv');
  await expectStarts('alfa', [11, 21, 31]);

  await tracksButton().click();
  await ui.button('Quitar alfa.srt').click();
  await answer('Descartar');
  await expect(ui.button('Quitar alfa.srt')).toHaveCount(0);
  expect(readFileSync(path, 'utf8')).toBe(original);
  await tracksButton().click();

  await importSrt(path);
  await tab('alfa').click();
  await selectRow(0);
  await nudge('+1 s').click();
  await ui.open(other);
  await answer('Guardar');
  await expect(heading).toHaveText('otro.mkv');
  expect(savedTimes(path)[0]).toEqual([11_000, 13_000]);
});

test('RF-52: al cerrar la app, cancelar la deja abierta y descartar la cierra', async () => {
  const path = await makeDirty();
  const original = readFileSync(path, 'utf8');
  const closeWindow = () =>
    ui.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());

  await closeWindow();
  await answer('Cancelar');
  // Más que el plazo que da el proceso principal a una página colgada.
  await ui.page.waitForTimeout(3500);
  expect(await ui.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(
    1,
  );

  await closeWindow();
  const closed = ui.app.waitForEvent('close');
  await answer('Descartar');
  await closed;
  expect(readFileSync(path, 'utf8')).toBe(original);

  // Lo descartado no se ofrece al volver.
  ui = await launch(configHome);
  await openPaused();
  await openEditor();
  await expect(tab('alfa')).toBeVisible();
  await expect(ui.page.getByRole('dialog')).toHaveCount(0);
});

test('RF-52: al cerrar la app, guardar escribe el archivo y cierra', async () => {
  const path = await makeDirty();
  await ui.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
  const closed = ui.app.waitForEvent('close');
  await answer('Guardar');
  await closed;
  expect(savedTimes(path)[0]).toEqual([11_000, 13_000]);
});

const recoveryDialog = () => ui.page.getByRole('dialog', { name: 'Recuperar cambios' });

/** Mata la app lanzada por la prueba, con un cambio pendiente ya anotado, y la vuelve a abrir. */
async function crashWithChanges(): Promise<string> {
  const path = await makeDirty();
  await expect.poll(storedData).toMatch(/"startMs":\s*11000/);
  const closed = ui.app.waitForEvent('close');
  ui.app.process().kill('SIGKILL');
  await closed;
  ui = await launch(configHome);
  await ui.openReady();
  await expect(recoveryDialog()).toBeVisible();
  await expect(recoveryDialog().getByRole('listitem')).toHaveText(['alfa']);
  return path;
}

test('RF-53: tras un cierre inesperado se recuperan los cambios', async () => {
  const path = await crashWithChanges();
  const original = readFileSync(path, 'utf8');
  await recoveryDialog().getByRole('button', { name: 'Recuperar', exact: true }).click();
  await expect(recoveryDialog()).toBeHidden();
  await pauseAt(0);
  await openEditor();
  await tab('alfa').click();
  await expectStarts('alfa', [11, 21, 31]);
  await expect(editorStatus()).toHaveText('Cambios sin guardar');
  expect(readFileSync(path, 'utf8')).toBe(original);
  await saveButton().click();
  await expect.poll(() => savedTimes(path)[0]).toEqual([11_000, 13_000]);
});

test('RF-53: descartar la recuperación deja el archivo como estaba', async () => {
  const path = await crashWithChanges();
  const original = readFileSync(path, 'utf8');
  await recoveryDialog().getByRole('button', { name: 'Descartar' }).click();
  await expect(recoveryDialog()).toBeHidden();
  await pauseAt(0);
  await openEditor();
  await tab('alfa').click();
  await expectStarts('alfa', [10, 20, 30]);
  await expect(editorStatus()).toHaveText('Sin cambios');
  expect(readFileSync(path, 'utf8')).toBe(original);
});

// ---- Línea de tiempo (RF-40 a RF-44) ----

/**
 * Arrastra un bloque `dx` píxeles desde su centro o desde su final y devuelve cuántos
 * milisegundos son, según lo que mide el bloque en pantalla.
 */
async function drag(
  name: string,
  index: number,
  dx: number,
  { edge = false, release = true } = {},
): Promise<number> {
  const target = block(name, index);
  const [start, end] = (await times(name))[index]!;
  const box = (await target.boundingBox())!;
  const x = edge ? box.x + box.width - 3 : box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await ui.page.mouse.move(x, y);
  await ui.page.mouse.down();
  await ui.page.mouse.move(x + dx, y, { steps: 8 });
  if (release) await ui.page.mouse.up();
  return (dx * (end - start)) / box.width;
}

/** Frases de 4 s, anchas de sobra para distinguir el centro de los extremos. */
const WIDE: CueSpec[] = [
  [8, 12, 'Frase primera'],
  [16, 20, 'Frase segunda'],
  [24, 28, 'Frase tercera'],
];

test('RF-41: arrastrar un bloque respeta el alcance y es un solo paso', async () => {
  const [path] = await prepare({ alfa: WIDE });
  await selectRow(1);
  await expect(lane('alfa').locator('button.block.moving')).toHaveCount(2);
  const delta = await drag('alfa', 1, 45);
  expect(delta).toBeGreaterThan(500);
  await expect.poll(async () => (await times('alfa'))[1]![0]).toBeGreaterThan(16_000);
  const moved = await times('alfa');
  const applied = moved[1]![0] - 16_000;
  expect(Math.abs(applied - delta)).toBeLessThan(100);
  expect(moved).toEqual([
    [8000, 12_000],
    [16_000 + applied, 20_000 + applied],
    [24_000 + applied, 28_000 + applied],
  ]);
  await saveButton().click();
  await expect.poll(() => savedTimes(path!)).toEqual(moved);
  await undoButton().click();
  await expectStarts('alfa', [8, 16, 24]);
  await expect(undoButton()).toBeDisabled();
});

test('RF-37 y RF-41: arrastrar con las dos pistas mueve ambas lo mismo', async () => {
  await prepare({ alfa: WIDE, beta: WIDE });
  await scope('Las dos pistas').click();
  await selectRow(1);
  await drag('alfa', 1, 45);
  await expect.poll(async () => (await times('alfa'))[1]![0]).toBeGreaterThan(16_500);
  const alfa = await times('alfa');
  await expectTimes('beta', alfa);
  expect(alfa[0]).toEqual([8000, 12_000]);
  await undoButton().click();
  await expectBoth([8, 16, 24], [8, 16, 24]);
  await expect(undoButton()).toBeDisabled();
});

test('RF-42: arrastrar un extremo solo cambia ese límite de la pista editada', async () => {
  const original: Times = [
    [8000, 12_000],
    [16_000, 20_000],
    [24_000, 28_000],
  ];
  await prepare({ alfa: WIDE, beta: WIDE });
  await scope('Las dos pistas').click();
  await selectRow(1);
  const delta = await drag('alfa', 1, 30, { edge: true });
  await expect.poll(async () => (await times('alfa'))[1]![1]).toBeGreaterThan(20_000);
  const [first, second, third] = await times('alfa');
  expect([first, second![0], third]).toEqual([original[0], 16_000, original[2]]);
  expect(Math.abs(second![1] - 20_000 - delta)).toBeLessThan(150);
  await expectTimes('beta', original);
});

test('RF-41: Escape cancela el arrastre', async () => {
  await prepare({ alfa: WIDE, beta: WIDE });
  await scope('Las dos pistas').click();
  await selectRow(1);
  await drag('alfa', 1, 60, { release: false });
  await expect.poll(async () => (await times('alfa'))[1]![0]).toBeGreaterThan(16_500);
  await ui.page.keyboard.press('Escape');
  await expectBoth([8, 16, 24], [8, 16, 24]);
  await ui.page.mouse.up();
  await expectBoth([8, 16, 24], [8, 16, 24]);
  await expect(undoButton()).toBeDisabled();
  await expect(editorStatus()).toHaveText('Sin cambios');
});

test('RF-43: zoom con los botones y con Ctrl y la rueda', async () => {
  const { page } = ui;
  await prepare({ alfa: WIDE });
  const width = async () => (await block('alfa', 0).boundingBox())!.width;
  const before = await width();
  await ui.button('Acercar la línea de tiempo').click();
  await expect.poll(async () => (await width()) / before).toBeCloseTo(1.5, 1);
  expect(
    await page
      .locator('app-timeline .scroller')
      .evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);
  await ui.button('Alejar la línea de tiempo').click();
  await expect.poll(async () => (await width()) / before).toBeCloseTo(1, 1);

  await page.locator('app-timeline .scroller').hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await width()) / before).toBeGreaterThan(1.3);
});

test('RF-43: al cambiar el tamaño de la ventana se ve el mismo intervalo', async () => {
  await prepare({ alfa: WIDE });
  await resize(1300, 800);
  for (let i = 0; i < 3; i++) await ui.button('Acercar la línea de tiempo').click();
  const scroller = ui.page.locator('app-timeline .scroller');
  // Parte de la pista que queda a la izquierda de la vista.
  const start = () => scroller.evaluate((element) => element.scrollLeft / element.scrollWidth);
  await scroller.evaluate((element) => (element.scrollLeft = element.scrollWidth * 0.4));
  await expect.poll(start).toBeCloseTo(0.4, 2);
  const width = () => scroller.evaluate((element) => element.clientWidth);
  const wide = await width();
  await resize(820, 800);
  await expect.poll(width).toBeLessThan(wide - 300);
  await ui.page.waitForTimeout(300);
  expect(await start()).toBeCloseTo(0.4, 2);
  await resize(1300, 800);
  await expect.poll(width).toBe(wide);
  await ui.page.waitForTimeout(300);
  expect(await start()).toBeCloseTo(0.4, 2);
});

// ---- Internas y archivos que cambian de sitio (RF-13, RF-18, RF-51) ----

test('RF-13 y RF-51: exporta una pista interna', async () => {
  const { page } = ui;
  await openPaused();
  await tracksButton().click();
  await expect(page.locator('app-tracks-panel')).toContainText('Imagen, no editable');
  await page
    .getByRole('group', { name: 'Subtítulo de abajo' })
    .getByRole('button', { name: 'Español', exact: true })
    .click();
  await tracksButton().click();
  await openEditor();
  await expect(rows().first()).toContainText('¿Ves la luz? Sigue encendida.');
  await expect(saveButton()).toHaveCount(0);
  const path = join(folder, 'exportada.srt');
  await simulateSaveDialog(path);
  await ui.button('Exportar como…').click();
  await expect(page.locator('app-message-bar')).toContainText('exportada.srt');
  expect(savedTimes(path)).toEqual(savedTimes(resolve('tests/fixtures/es.srt')));
  expect(readFileSync(path, 'utf8')).toContain('¿Ves la luz? Sigue encendida.');
});

test('RF-18: al reabrir el vídeo renombrado vuelven sus pistas, posición y color', async () => {
  const video = join(folder, 'peli.mkv');
  copyFileSync(VIDEO, video);
  const top = writeSrt('alfa', [[10, 14, 'Texto alfa']]);
  const bottom = writeSrt('beta', [[10, 14, 'Texto beta']]);
  await openPaused(video);
  await importSrt(bottom);
  await importSrt(top);
  await tracksButton().click();
  await ui.page
    .getByRole('group', { name: 'Color de alfa' })
    .getByRole('button', { name: 'Celeste' })
    .click();
  // El celeste ya lo lleva la interna en francés: hay que esperar a que se anote el segundo.
  await expect.poll(() => storedData().split('#7fdcf0').length - 1).toBe(2);
  await ui.app.close();

  const renamed = join(folder, 'otro nombre.mkv');
  renameSync(video, renamed);
  ui = await launch(configHome);
  await openPaused(renamed);
  await pauseAt(11_000);
  const zones = ui.page.locator('app-subtitle-overlay .zone');
  const words = async (index: number) =>
    (await zones.nth(index).innerText()).replace(/\s+/g, ' ').trim();
  await expect.poll(() => words(0)).toBe('Texto alfa');
  await expect.poll(() => words(1)).toBe('Texto beta');
  await expect(zones.nth(0).locator('.split')).toHaveCSS('color', 'rgb(127, 220, 240)');
});

test('RF-18: avisa de un SRT movido y deja localizarlo', async () => {
  const path = writeSrt('alfa', [[10, 14, 'Texto alfa']]);
  await openPaused();
  await importSrt(path);
  await expect.poll(storedData).toContain('alfa.srt');
  await ui.app.close();

  mkdirSync(join(folder, 'guardados'));
  const moved = join(folder, 'guardados', 'alfa.srt');
  renameSync(path, moved);
  ui = await launch(configHome);
  await openPaused();
  await expect(ui.page.locator('app-message-bar').getByRole('alert')).toContainText(
    'No se encuentra «alfa.srt»',
  );
  await tracksButton().click();
  await simulateOpenDialog([moved]);
  await ui.button('Localizar alfa.srt').click();
  await expect(ui.page.getByRole('combobox', { name: 'Codificación de alfa.srt' })).toBeVisible();
  await tracksButton().click();
  await pauseAt(11_000);
  await expect
    .poll(async () =>
      (await ui.page.locator('app-subtitle-overlay').innerText()).replace(/\s+/g, ' ').trim(),
    )
    .toBe('Texto alfa');
});

// ---- Vocabulario (RF-60 a RF-65) ----

const word = (text: string) =>
  ui.page.locator('app-subtitle-overlay').getByRole('button', { name: text, exact: true });
const vocabularyButton = () => ui.page.getByRole('button', { name: 'Vocabulario', exact: true });
const entries = () => ui.page.locator('app-vocabulary-panel li');

/** El diccionario no se abre de verdad: se anota la dirección. */
const interceptBrowser = () =>
  ui.app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { openedUrls: opened });
    shell.openExternal = async (url) => void opened.push(url);
  });
const openedUrls = () =>
  ui.app.evaluate(() => (globalThis as unknown as { openedUrls: string[] }).openedUrls);

async function prepareWords(): Promise<void> {
  await interceptBrowser();
  const path = writeSrt('words.en', [[10, 14, 'bright lantern window']]);
  await openPaused();
  await importSrt(path);
  await ui.button('Reproducir').click();
  await ui.page.getByRole('slider', { name: 'Posición del vídeo' }).fill('10500');
}

test('RF-60 a RF-63: consultar una palabra, volver a su momento y borrar', async ({}, info) => {
  const { page } = ui;
  await prepareWords();
  await word('lantern').click();
  await expect.poll(async () => (await ui.state()).paused).toBe(true);
  const card = page.locator('app-word-card');
  await expect(card.getByRole('heading')).toHaveText('lantern');
  await expect(card).toContainText('bright lantern window');
  await expect(card).toContainText('necesita conexión');
  await card.getByRole('link', { name: 'Ver significado en internet' }).click();
  await expect.poll(openedUrls).toHaveLength(1);
  expect((await openedUrls())[0]).toMatch(/^https:\/\/.*lantern/);
  await page.screenshot({ path: info.outputPath('palabra.png') });
  await card.getByRole('button', { name: 'Seguir viendo' }).click();
  await expect.poll(async () => (await ui.state()).paused).toBe(false);
  await expect(card).toHaveCount(0);

  await word('window').click();
  await expect(card.getByRole('heading')).toHaveText('window');
  await pauseAt(40_000);
  await vocabularyButton().click();
  await expect(entries()).toHaveCount(2);
  await ui.button('Ir a 00:10, palabra lantern').click();
  await expect.poll(async () => Math.abs((await ui.state()).positionMs - 10_000)).toBeLessThan(150);
  expect((await ui.state()).paused).toBe(true);

  await ui.button('Borrar lantern').click();
  await expect(entries()).toHaveCount(1);
  await expect(entries()).toContainText('window');
  await ui.button('Borrar las de este vídeo').click();
  await expect(entries()).toHaveCount(1);
  await ui.button('Pulsa otra vez para borrar').click();
  await expect(entries()).toHaveCount(0);
});

test('RF-61, RF-62 y RF-65: desde otro vídeo se abre el de la palabra', async () => {
  await prepareWords();
  await word('bright').click();
  await expect(ui.page.locator('app-word-card')).toBeVisible();
  await expect.poll(storedData).toContain('bright lantern window');

  const other = join(folder, 'corto.mkv');
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y'],
    ...['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=20'],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', other],
  ]);
  await openPaused(other);
  await vocabularyButton().click();
  await expect(entries()).toHaveCount(0);
  await ui.button('Todos los vídeos').click();
  await expect(entries()).toHaveCount(1);
  await expect(entries()).toContainText('prueba.mkv');
  await expect(ui.page.locator('app-vocabulary-panel .path')).toContainText(configHome);
  await ui.button('Abrir en 00:10, palabra bright').click();
  await expect(ui.page.getByRole('heading', { level: 1 })).toHaveText('prueba.mkv');
  await expect.poll(async () => (await ui.state()).positionMs).toBeGreaterThanOrEqual(9900);
  expect((await ui.state()).positionMs).toBeLessThan(20_000);
});

// ---- Accesibilidad y ventana mínima ----

/** axe se evalúa por el puente de depuración: la CSP impide añadirlo como script. */
async function loadAxe(): Promise<void> {
  await ui.page.evaluate(readFileSync(resolve('node_modules/axe-core/axe.min.js'), 'utf8'));
}

/** Sin infracciones de axe y sin desborde horizontal en el estado que se ve. */
async function checkState(state: string): Promise<void> {
  const violations = await ui.page.evaluate(async (): Promise<string[]> => {
    const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
    const result = await axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
    });
    return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
  });
  expect.soft(violations, `axe: ${state}`).toEqual([]);

  const overflow = await ui.page.evaluate((): string[] => {
    const root = document.documentElement;
    const found = root.scrollWidth > root.clientWidth ? ['documento'] : [];
    // La línea de tiempo se desplaza en horizontal a propósito.
    for (const element of document.querySelectorAll<HTMLElement>(
      'button, select, input, textarea, a[href]',
    )) {
      const box = element.getBoundingClientRect();
      if (element.closest('.scroller') || !element.checkVisibility() || box.width <= 1) continue;
      if (box.right > root.clientWidth + 1 || box.left < -1) found.push(element.outerHTML);
    }
    for (const element of document.querySelectorAll<HTMLElement>(
      'app-editor-panel, app-editor-panel ol, app-vocabulary-panel, app-vocabulary-panel .list, app-tracks-panel, dialog[open], [role="menu"]',
    )) {
      if (element.scrollWidth > element.clientWidth + 1) found.push(element.tagName);
    }
    return found;
  });
  expect.soft(overflow, `desborde: ${state}`).toEqual([]);
}

test('accesibilidad y 800×560: editor, menú, pistas y diálogos', async ({}, info) => {
  const { page } = ui;
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await resize(800, 560);
  await prepare(PAIR);
  await loadAxe();
  await selectRow(1);
  await checkState('editor');
  await shot('editor');

  await page.locator('.work .stage').click({ button: 'right', position: { x: 20, y: 20 } });
  await expect(page.getByRole('menu', { name: 'Acciones' })).toBeVisible();
  await checkState('menú');
  await shot('menu');
  await page.keyboard.press('Escape');

  await convertButton().click();
  await expect(speedDialog()).toBeVisible();
  await checkState('convertir velocidad');
  await shot('velocidad');
  await page.keyboard.press('Escape');

  await tracksButton().click();
  await expect(page.locator('app-tracks-panel')).toBeVisible();
  await checkState('pistas');
  await shot('pistas');
  await tracksButton().click();

  await nudge('+1 s').click();
  await tracksButton().click();
  await ui.button('Quitar alfa.srt').click();
  await expect(unsavedDialog()).toBeVisible();
  await checkState('cambios sin guardar');
  await shot('sin-guardar');
  await answer('Cancelar');
});

test('accesibilidad y 800×560: vocabulario y ficha de palabra', async ({}, info) => {
  await resize(800, 560);
  await prepareWords();
  await loadAxe();
  await word('lantern').click();
  await expect(ui.page.locator('app-word-card')).toBeVisible();
  await checkState('ficha de palabra');
  await ui.page.screenshot({ path: info.outputPath('ficha.png') });
  await vocabularyButton().click();
  await expect(entries()).toHaveCount(1);
  await checkState('vocabulario');
  await ui.page.screenshot({ path: info.outputPath('vocabulario.png') });
});

test('accesibilidad y 800×560: diálogo de recuperación', async ({}, info) => {
  await crashWithChanges();
  await resize(800, 560);
  await loadAxe();
  await checkState('recuperación');
  await ui.page.screenshot({ path: info.outputPath('recuperacion.png') });
});

// ---- Teclado y foco ----

test('accesibilidad: un botón que se agota o un aviso que se cierra no pierden el foco', async () => {
  const { page } = ui;
  await prepare({ alfa: three(10, 15, 20) });
  await selectRow(0);
  await nudge('+1 s').click();
  await undoButton().focus();
  await page.keyboard.press('Enter');
  await expect(undoButton()).toBeDisabled();
  await expect(undoButton()).toBeFocused();

  const zoomIn = ui.button('Acercar la línea de tiempo');
  await zoomIn.focus();
  await expect(async () => {
    await page.keyboard.press('Enter');
    await expect(zoomIn).toBeDisabled({ timeout: 100 });
  }).toPass();
  await expect(zoomIn).toBeFocused();

  await simulateSaveDialog(join(folder, 'copia.srt'));
  await ui.button('Guardar como…').click();
  const close = page.locator('app-message-bar').getByRole('button', { name: 'Cerrar' });
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(close).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
});

test('accesibilidad: el menú se abre con el teclado y devuelve el foco', async () => {
  const { page } = ui;
  await openPaused();
  const play = ui.button('Reproducir');
  await play.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Acciones' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(play).toBeFocused();
});

test('accesibilidad y 800×560: la ventana de pistas no tapa el subtítulo con foco', async () => {
  const { page } = ui;
  await resize(800, 560);
  await openPaused();
  await importSrt(writeSrt('ancha', [[10, 14, 'una frase bastante larga para quedar debajo']]));
  await pauseAt(11_000);
  await tracksButton().click();
  // Al abrirse, la ventana se lleva el foco: hay que esperar antes de moverlo.
  await expect(page.locator('app-tracks-panel :focus')).toHaveCount(1);
  await word('debajo').focus();
  await expect(page.locator('app-tracks-panel')).toHaveCount(0);
  await expect(word('debajo')).toBeFocused();
});
