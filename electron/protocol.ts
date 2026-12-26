// Sirve la interfaz con un protocolo propio y una política de seguridad de contenido estricta.
import { protocol } from 'electron';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

export const APP_SCHEME = 'app';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    `style-src 'self' 'nonce-${nonce}'`,
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Ruta del archivo pedido, o `null` si intenta salir de la carpeta. */
export function resolveAsset(root: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = normalize(join(root, decoded === '/' ? 'index.html' : decoded));
  return file.startsWith(normalize(root) + sep) ? file : null;
}

export function serveApp(roots: Record<string, string>): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    const root = roots[url.host];
    const file = root ? resolveAsset(root, url.pathname) : null;
    if (!file) return new Response(null, { status: 404 });
    try {
      let body: Buffer | string = await readFile(file);
      const nonce = randomBytes(16).toString('base64');
      if (extname(file) === '.html') {
        // Angular añade sus estilos en ejecución y necesita el mismo nonce.
        body = body.toString('utf8').replace('<app-root', `<app-root ngCspNonce="${nonce}"`);
      }
      return new Response(body as BodyInit, {
        headers: {
          'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
          'Content-Security-Policy': contentSecurityPolicy(nonce),
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}
