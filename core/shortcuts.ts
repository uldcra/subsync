// Qué hace cada tecla y cuándo hay que dejarla en paz (RF-71 y RF-07).

export type ShortcutAction =
  | 'open'
  | 'togglePlay'
  | 'back'
  | 'forward'
  | 'toggleFullscreen'
  | 'biggerText'
  | 'smallerText'
  | 'save'
  | 'saveAs'
  | 'undo'
  | 'redo'
  | 'escape';

/** Qué tipo de control tiene el foco. */
export type FocusKind = 'text' | 'button' | 'slider' | 'select' | 'other';

export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export function shortcutFor(
  press: KeyPress,
  focus: FocusKind,
  mac: boolean,
): ShortcutAction | null {
  if (press.key === 'Escape') return 'escape';

  const command = mac ? press.metaKey : press.ctrlKey;
  const otherModifier = mac ? press.ctrlKey : press.metaKey;
  if (otherModifier || press.altKey) return null;

  // No actúan mientras se escribe en un campo.
  if (focus === 'text') return null;

  if (command) {
    switch (press.key.toLowerCase()) {
      case 'o':
        return press.shiftKey ? null : 'open';
      case 's':
        return press.shiftKey ? 'saveAs' : 'save';
      case 'z':
        return press.shiftKey ? 'redo' : 'undo';
      default:
        return null;
    }
  }

  switch (press.key) {
    case ' ':
      // Los botones y las listas ya usan el espacio para lo suyo.
      return focus === 'button' || focus === 'select' ? null : 'togglePlay';
    case 'ArrowLeft':
      return focus === 'slider' || focus === 'select' ? null : 'back';
    case 'ArrowRight':
      return focus === 'slider' || focus === 'select' ? null : 'forward';
    case 'f':
    case 'F':
      return focus === 'select' ? null : 'toggleFullscreen';
    case '+':
      return focus === 'select' ? null : 'biggerText';
    case '-':
    case '−':
      return focus === 'select' ? null : 'smallerText';
    default:
      return null;
  }
}

export interface ShortcutHelp {
  readonly label: string;
  readonly keys: string;
}

/** Solo los atajos que ya funcionan. Cada entrega amplía la lista. */
export function shortcutHelp(mac: boolean): ShortcutHelp[] {
  const command = mac ? 'Cmd' : 'Ctrl';
  return [
    { label: 'Abrir vídeo', keys: `${command} + O` },
    { label: 'Reproducir o pausar', keys: 'Espacio' },
    { label: 'Retroceder o avanzar', keys: '← / →' },
    { label: 'Texto más grande o pequeño', keys: '+ / −' },
    { label: 'Pantalla completa', keys: 'F' },
    { label: 'Salir de pantalla completa', keys: 'Esc' },
    { label: 'Guardar la pista', keys: `${command} + S` },
    { label: 'Guardar como', keys: `${command} + Mayús + S` },
    { label: 'Deshacer', keys: `${command} + Z` },
    { label: 'Rehacer', keys: `${command} + Mayús + Z` },
    { label: 'Zoom de la línea de tiempo', keys: `${command} + rueda` },
  ];
}
