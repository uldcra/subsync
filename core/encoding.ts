// Detección y conversión de codificaciones (RF-11). Windows-1252 va con tabla propia:
// el soporte de `TextDecoder` para ella no es igual en todos los motores.
import type { SubtitleEncoding } from '../shared/subtitles';

export interface DecodedSubtitle {
  readonly text: string;
  readonly encoding: SubtitleEncoding;
  readonly uncertain: boolean;
}

export type EncodedSubtitle =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly unsupported: string };

/** Puntos de código de los bytes 0x80 a 0x9F. Los cinco sin asignar se quedan como están. */
const HIGH_CONTROLS = [
  0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
  0x0152, 0x8d, 0x017d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc,
  0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178,
];
const UNASSIGNED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d]);
const BYTE_OF_HIGH_CONTROL = new Map(HIGH_CONTROLS.map((code, index) => [code, 0x80 + index]));
const BOM = [0xef, 0xbb, 0xbf];

function decode1252(bytes: Uint8Array): string {
  const codes = new Uint16Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    codes[i] = byte >= 0x80 && byte <= 0x9f ? HIGH_CONTROLS[byte - 0x80] : byte;
  }
  let text = '';
  // Por trozos, para no superar el límite de argumentos.
  for (let i = 0; i < codes.length; i += 8192) {
    text += String.fromCharCode(...codes.subarray(i, i + 8192));
  }
  return text;
}

function decodeStrictUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Demasiados caracteres de control: no parece texto en esta codificación. */
function looksBinary(text: string): boolean {
  if (text.includes('\0')) return true;
  const controls = text.match(/[\x01-\x08\x0b\x0e-\x1f\x7f]/g)?.length ?? 0;
  return controls > text.length * 0.01;
}

/** Más secuencias UTF-8 que bytes sueltos: probablemente es UTF-8 dañado, no Windows-1252. */
function looksLikeDamagedUtf8(bytes: Uint8Array): boolean {
  let sequences = 0;
  let strays = 0;
  for (let i = 0; i < bytes.length; i++) {
    const lead = bytes[i];
    if (lead < 0x80) continue;
    let extra = 0;
    if (lead >= 0xc2 && lead <= 0xdf) extra = 1;
    else if (lead >= 0xe0 && lead <= 0xef) extra = 2;
    else if (lead >= 0xf0 && lead <= 0xf4) extra = 3;
    let valid = extra > 0;
    for (let k = 1; valid && k <= extra; k++) valid = (bytes[i + k] & 0xc0) === 0x80;
    if (valid) {
      sequences++;
      i += extra;
    } else {
      strays++;
    }
  }
  return sequences > strays;
}

export function decodeSubtitle(bytes: Uint8Array, forced?: SubtitleEncoding): DecodedSubtitle {
  if (forced === 'windows-1252') {
    return { text: decode1252(bytes), encoding: forced, uncertain: false };
  }
  if (forced) {
    // `TextDecoder` quita el BOM por su cuenta.
    return { text: new TextDecoder().decode(bytes), encoding: forced, uncertain: false };
  }

  const strict = decodeStrictUtf8(bytes);
  if (BOM.every((byte, index) => bytes[index] === byte)) {
    const text = strict ?? new TextDecoder().decode(bytes);
    return { text, encoding: 'utf-8-bom', uncertain: strict === null || looksBinary(text) };
  }
  if (strict !== null) {
    return { text: strict, encoding: 'utf-8', uncertain: looksBinary(strict) };
  }
  const text = decode1252(bytes);
  const uncertain =
    bytes.some((byte) => UNASSIGNED.has(byte)) || looksBinary(text) || looksLikeDamagedUtf8(bytes);
  return { text, encoding: 'windows-1252', uncertain };
}

function byteOf(code: number): number | undefined {
  if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) return code;
  return BYTE_OF_HIGH_CONTROL.get(code);
}

/** `unsupported` reúne, sin repetir, los caracteres que la codificación no tiene. */
export function encodeSubtitle(text: string, encoding: SubtitleEncoding): EncodedSubtitle {
  const body = text.replace(/^\uFEFF/, '');
  if (encoding !== 'windows-1252') {
    const prefix = encoding === 'utf-8-bom' ? '\uFEFF' : '';
    return { ok: true, bytes: new TextEncoder().encode(prefix + body) };
  }

  const bytes = new Uint8Array(body.length);
  const unsupported = new Set<string>();
  let length = 0;
  for (const character of body) {
    const byte = byteOf(character.codePointAt(0) ?? 0);
    if (byte === undefined) unsupported.add(character);
    else bytes[length++] = byte;
  }
  return unsupported.size > 0
    ? { ok: false, unsupported: [...unsupported].join('') }
    : { ok: true, bytes: bytes.slice(0, length) };
}
