// Empaqueta el proceso principal y el preload (que, con sandbox, debe ser un único archivo).
import { build } from 'esbuild';

await build({
  entryPoints: ['electron/main.ts', 'electron/preload.ts'],
  outdir: 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron', 'electron-libmpv'],
});
