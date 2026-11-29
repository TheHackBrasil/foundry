// Vitest local da frente demo-ensaio: o vitest.config do app cobre so
// shared/, server/ e operador/ e o da pasta harness cobre so *.test.ts de
// primeiro nivel. Rode da pasta app/:
//   npx vitest run --config harness/demo-mandatos/vitest.config.ts
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: dirname(fileURLToPath(import.meta.url)),
  test: {
    include: ['*.test.ts'],
    testTimeout: 20_000,
  },
});
