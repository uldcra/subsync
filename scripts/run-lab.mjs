// Abre el laboratorio del motor (SUBSYNC_LAB=1) en los tres sistemas: `VAR=valor` no vale en cmd.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
await import('./build-electron.mjs');

// El paquete `electron` exporta la ruta de su ejecutable.
const { default: electron } = await import('electron');
const child = spawn(electron, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, SUBSYNC_LAB: '1' },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});
child.on('close', (code) => process.exit(code ?? 1));
