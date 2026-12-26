// Reconoce un vídeo aunque cambie de nombre o carpeta (RF-64), sin leerlo entero.
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';

const SAMPLE_BYTES = 64 * 1024;

/** Tamaño y huella del inicio, el medio y el final. */
export async function fingerprintFile(path: string): Promise<string> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(SAMPLE_BYTES);
    const last = Math.max(0, size - SAMPLE_BYTES);
    for (const position of [0, Math.floor(last / 2), last]) {
      const { bytesRead } = await file.read(buffer, 0, SAMPLE_BYTES, position);
      hash.update(buffer.subarray(0, bytesRead));
    }
    return `${size}-${hash.digest('hex')}`;
  } finally {
    await file.close();
  }
}

/** La duración va en segundos para que no influyan diferencias de redondeo. */
export const videoIdOf = (fingerprint: string, durationMs: number): string =>
  createHash('sha256')
    .update(`${fingerprint}:${Math.round(durationMs / 1000)}`)
    .digest('hex');
