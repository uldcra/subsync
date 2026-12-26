import { describe, expect, it } from 'vitest';
import {
  shortcutFor,
  shortcutHelp,
  type FocusKind,
  type KeyPress,
  type ShortcutAction,
} from '../../core/shortcuts';

const press = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

const KEYS: [string, ShortcutAction][] = [
  [' ', 'togglePlay'],
  ['ArrowLeft', 'back'],
  ['ArrowRight', 'forward'],
  ['f', 'toggleFullscreen'],
  ['F', 'toggleFullscreen'],
  ['Escape', 'escape'],
];

describe.each([
  ['Windows y Linux', false],
  ['macOS', true],
])('atajos en %s', (_system, mac) => {
  const command = mac ? { metaKey: true } : { ctrlKey: true };
  const other = mac ? { ctrlKey: true } : { metaKey: true };

  it.each(KEYS)('RF-71: la tecla «%s» hace %s', (key, action) => {
    expect(shortcutFor(press(key), 'other', mac)).toBe(action);
  });

  it('RF-01: Ctrl o Cmd + O abre un vídeo, según el sistema', () => {
    expect(shortcutFor(press('o', command), 'other', mac)).toBe('open');
    expect(shortcutFor(press('O', command), 'button', mac)).toBe('open');
  });

  it('RF-71: el modificador del otro sistema, Alt o Mayús no abren', () => {
    expect(shortcutFor(press('o', other), 'other', mac)).toBeNull();
    expect(shortcutFor(press('o', { ...command, altKey: true }), 'other', mac)).toBeNull();
    expect(shortcutFor(press('o', { ...command, shiftKey: true }), 'other', mac)).toBeNull();
    expect(shortcutFor(press('o'), 'other', mac)).toBeNull();
  });

  it('RF-71: con modificador, las teclas sueltas no actúan', () => {
    expect(shortcutFor(press(' ', command), 'other', mac)).toBeNull();
    expect(shortcutFor(press('f', command), 'other', mac)).toBeNull();
    expect(shortcutFor(press('ArrowLeft', { altKey: true }), 'other', mac)).toBeNull();
  });

  it.each([' ', 'ArrowLeft', 'ArrowRight', 'f', 'F', 'x'])(
    'RF-71: «%s» no actúa en un campo de texto',
    (key) => {
      expect(shortcutFor(press(key), 'text', mac)).toBeNull();
    },
  );

  it('RF-71: Ctrl o Cmd + O no actúa en un campo de texto', () => {
    expect(shortcutFor(press('o', command), 'text', mac)).toBeNull();
  });

  it.each<FocusKind>(['text', 'button', 'slider', 'select', 'other'])(
    'RF-05: Escape actúa con el foco en %s',
    (focus) => {
      expect(shortcutFor(press('Escape'), focus, mac)).toBe('escape');
    },
  );

  it('RF-07: el espacio se deja a botones y listas', () => {
    expect(shortcutFor(press(' '), 'button', mac)).toBeNull();
    expect(shortcutFor(press(' '), 'select', mac)).toBeNull();
    expect(shortcutFor(press(' '), 'slider', mac)).toBe('togglePlay');
  });

  it.each(['ArrowLeft', 'ArrowRight'])('RF-07: «%s» se deja a deslizadores y listas', (key) => {
    expect(shortcutFor(press(key), 'slider', mac)).toBeNull();
    expect(shortcutFor(press(key), 'select', mac)).toBeNull();
    expect(shortcutFor(press(key), 'button', mac)).not.toBeNull();
  });

  it('RF-07: la F se deja a las listas, no a botones ni deslizadores', () => {
    expect(shortcutFor(press('f'), 'select', mac)).toBeNull();
    expect(shortcutFor(press('f'), 'button', mac)).toBe('toggleFullscreen');
    expect(shortcutFor(press('f'), 'slider', mac)).toBe('toggleFullscreen');
  });

  it('RF-71: una tecla sin atajo no hace nada', () => {
    expect(shortcutFor(press('x'), 'other', mac)).toBeNull();
  });

  it('RF-71: la ayuda nombra el modificador del sistema', () => {
    const open = shortcutHelp(mac).find((help) => help.label === 'Abrir vídeo');
    expect(open?.keys).toBe(mac ? 'Cmd + O' : 'Ctrl + O');
  });
});
