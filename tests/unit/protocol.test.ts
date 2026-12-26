import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { contentSecurityPolicy, resolveAsset } from '../../electron/protocol';

vi.mock('electron', () => ({
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
}));

const root = resolve('/srv/app/browser');

describe('archivos de la interfaz', () => {
  it('sirve index.html en la raíz', () => {
    expect(resolveAsset(root, '/')).toBe(join(root, 'index.html'));
  });

  it('resuelve archivos de dentro de la carpeta', () => {
    expect(resolveAsset(root, '/main.js')).toBe(join(root, 'main.js'));
    expect(resolveAsset(root, '/media/letra%20uno.woff2')).toBe(
      join(root, 'media', 'letra uno.woff2'),
    );
  });

  it.each([
    '/../secreto',
    '/../../etc/passwd',
    '/media/../../secreto',
    '/%2e%2e/secreto',
    '/%2E%2E/%2E%2E/etc/passwd',
    '/%2e%2e%2fsecreto',
    '/..%2f..%2fetc%2fpasswd',
    '/..%2Fbrowser-otro/secreto',
    '/../browser',
    '',
  ])('no deja salir de la carpeta con «%s»', (pathname) => {
    expect(resolveAsset(root, pathname)).toBeNull();
  });

  it('no descodifica dos veces', () => {
    expect(resolveAsset(root, '/%252e%252e/secreto')).toBe(join(root, '%2e%2e', 'secreto'));
  });

  it.each(['/%', '/%zz', '/%2', '/%c0%ae%c0%ae/secreto', '/%ff'])(
    'rechaza la secuencia mal formada «%s»',
    (pathname) => {
      expect(resolveAsset(root, pathname)).toBeNull();
    },
  );
});

describe('política de seguridad de contenido', () => {
  const policy = contentSecurityPolicy('abc123');
  const directives = policy.split('; ');

  it('no admite unsafe-inline ni unsafe-eval', () => {
    expect(policy).not.toContain('unsafe-inline');
    expect(policy).not.toContain('unsafe-eval');
  });

  it('bloquea todo por defecto y solo admite scripts propios', () => {
    expect(directives).toContain("default-src 'none'");
    expect(directives).toContain("script-src 'self'");
  });

  it('admite los estilos con el nonce recibido', () => {
    expect(directives).toContain("style-src 'self' 'nonce-abc123'");
  });
});
