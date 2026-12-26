import { defineConfig } from 'vitest/config';

// Lógica sin interfaz: Node, sin Angular ni navegador.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
