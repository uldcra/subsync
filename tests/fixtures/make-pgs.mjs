// Genera una pista de subtítulos de imagen (PGS, «.sup») para el vídeo de prueba.
// FFmpeg no sabe convertir texto en imagen, así que se escriben los segmentos a mano.
import { writeFileSync } from 'node:fs';

const [output] = process.argv.slice(2);
const WIDTH = 1920;
const HEIGHT = 1080;
const BOX = { width: 600, height: 80, x: 660, y: 900 };

const u16 = (n) => [(n >> 8) & 0xff, n & 0xff];
const u24 = (n) => [(n >> 16) & 0xff, ...u16(n & 0xffff)];
const u32 = (n) => [...u16((n >>> 16) & 0xffff), ...u16(n & 0xffff)];

function segment(seconds, type, data) {
  const pts = Math.round(seconds * 90000);
  return Buffer.from([0x50, 0x47, ...u32(pts), ...u32(0), type, ...u16(data.length), ...data]);
}

// Cada línea es una sola tirada del color 1, seguida del fin de línea.
const rle = Array.from({ length: BOX.height }, () => [
  0x00,
  0xc0 | (BOX.width >> 8),
  BOX.width & 0xff,
  1,
  0x00,
  0x00,
]).flat();

const composition = (seconds, number, objects) =>
  segment(seconds, 0x16, [
    ...u16(WIDTH),
    ...u16(HEIGHT),
    0x10,
    ...u16(number),
    objects ? 0x80 : 0x00,
    0x00,
    0x00,
    objects ? 1 : 0,
    ...(objects ? [...u16(0), 0, 0, ...u16(BOX.x), ...u16(BOX.y)] : []),
  ]);

const window = (seconds) =>
  segment(seconds, 0x17, [
    1,
    0,
    ...u16(BOX.x),
    ...u16(BOX.y),
    ...u16(BOX.width),
    ...u16(BOX.height),
  ]);

function show(seconds, number) {
  return [
    composition(seconds, number, true),
    window(seconds),
    // Paleta: color 1, blanco opaco (Y, Cr, Cb, alfa).
    segment(seconds, 0x14, [0, 0, 1, 235, 128, 128, 255]),
    segment(seconds, 0x15, [
      ...u16(0),
      0,
      0xc0,
      ...u24(rle.length + 4),
      ...u16(BOX.width),
      ...u16(BOX.height),
      ...rle,
    ]),
    segment(seconds, 0x80, []),
  ];
}

const hide = (seconds, number) => [
  composition(seconds, number, false),
  window(seconds),
  segment(seconds, 0x80, []),
];

writeFileSync(output, Buffer.concat([...show(2, 0), ...hide(5, 1), ...show(10, 2), ...hide(13, 3)]));
