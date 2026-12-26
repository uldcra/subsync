// Parche sobre electron-libmpv 1.2.6 (solo Linux). Se ejecuta tras `npm install`.
//
// Con GPU AMD, Electron 45 rechaza al importar los búferes en mosaico que elige el paquete
// («gbm_bo_import» devuelve nulo y el vídeo sale negro). Con búferes lineales funciona.
// Se prueba primero lineal y, si el controlador no lo admite, se sigue como hacía el paquete.
// Detalle en specs/decisiones.md.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../node_modules/electron-libmpv/', import.meta.url);
const file = new URL('src/gpu_backend_linux.h', root);
const MARKER = 'SUBSYNC: lineal primero';
const ANCHOR = 'for (const auto& cand : candidates) {';

const PATCH = `
            // ${MARKER}
            if (gbm_bo_create_with_modifiers2_ || gbm_bo_create_with_modifiers_) {
                uint64_t preferred_mod = kDrmFormatModLinear;
                gbm_bo* bo = allocBoWithModifiers(w, h, cand.gbm_fmt, &preferred_mod, 1);
                if (bo) {
                    int planes = gbm_bo_get_plane_count_ ? gbm_bo_get_plane_count_(bo) : 1;
                    if (planes != 1) {
                        gbm_bo_destroy_(bo);
                    } else if (tryAttachBo(slot, bo, cand, w, h, last_diag)) {
                        return true;
                    }
                }
            }
`;

const source = readFileSync(file, 'utf8');
if (!source.includes(MARKER)) {
  if (source.split(ANCHOR).length !== 2) {
    throw new Error('electron-libmpv ha cambiado: hay que revisar scripts/patch-engine.mjs');
  }
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(file, source.replace(ANCHOR, ANCHOR + PATCH.replaceAll('\n', eol)));
  console.log('electron-libmpv: parche aplicado');
}

// El paquete ya se compiló al instalarse, así que hay que recompilarlo.
if (process.platform === 'linux') {
  execFileSync('npm', ['rebuild', 'electron-libmpv'], {
    cwd: new URL('..', import.meta.url),
    stdio: 'inherit',
  });
}
